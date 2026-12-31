"use server";

import { completeFlowOrGetUrl } from "@/lib/actions/flow";
import { continueWithExistingAccount, isAccountExistsError } from "@/lib/asncy/existing-account";
import { checkIdpAccess } from "@/lib/asncy/idp-policy";
import { setRegistrationProofCookie } from "@/lib/asncy/registration-proof";
import { getBindingIdCookie } from "@/lib/server/fingerprint";
import { isIdpFlowProofValid } from "@/lib/server/idp-flow-proof";
import { createLogger } from "@/lib/server/logger";
import { getServiceConfig } from "@/lib/server/service-url";
import { createSessionAndUpdateCookie, createSessionForIdpAndUpdateCookie } from "@/lib/server/session-cookie";
import { setUserVerificationCheckCookie } from "@/lib/server/verification-check";
import { checkEmailVerification, checkMFAFactors } from "@/lib/server/verify-helper";
import {
  addHumanUser,
  addIDPLink,
  getIDPByID,
  getLoginSettings,
  getUserByID,
  listAuthenticationMethodTypes,
  retrieveIDPIntent,
} from "@/lib/server/zitadel";
import { Code, ConnectError, Duration, create } from "@zitadel/client";
import { Factors } from "@zitadel/proto/zitadel/session/v2/session_pb";
import { Checks, ChecksJson, ChecksSchema } from "@zitadel/proto/zitadel/session/v2/session_service_pb";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";

const logger = createLogger("register");

const MAX_SESSION_RETRIES = 3;
const RETRY_DELAYS_MS = [500, 1000, 2000];

/**
 * After user creation, backend projections (users, login_names) may not be updated yet.
 * This helper retries createSessionAndUpdateCookie on NotFound errors with increasing delays.
 */
async function createSessionWithRetry(command: { checks: Checks; requestId: string | undefined; lifetime?: Duration }) {
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_SESSION_RETRIES; attempt++) {
    try {
      return await createSessionAndUpdateCookie(command);
    } catch (error) {
      lastError = error;
      const isNotFound = error instanceof ConnectError && error.code === Code.NotFound;
      const isLastAttempt = attempt + 1 >= MAX_SESSION_RETRIES;
      if (!isNotFound || isLastAttempt) {
        throw error;
      }
      const delay = RETRY_DELAYS_MS[attempt] ?? 2000;
      logger.warn(
        `Session creation failed with NotFound (attempt ${attempt + 1}/${MAX_SESSION_RETRIES}), retrying in ${delay}ms...`,
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

type RegisterUserCommand = {
  email: string;
  password?: string;
  organization: string;
  requestId?: string;
};

type FlowResult = { error: string } | { redirect: string } | { samlData: { url: string; fields: Record<string, string> } };

/** Creates the account. If the address already has one, the result leads to the sign-in instead. */
async function addUserOrContinue({
  email,
  password,
  organization,
  requestId,
}: RegisterUserCommand): Promise<{ userId: string } | FlowResult> {
  const { serviceConfig } = getServiceConfig(await headers());

  try {
    const { userId } = await addHumanUser({ serviceConfig, email, password: password || undefined, organization });
    return { userId };
  } catch (error) {
    if (isAccountExistsError(error)) {
      const next = await continueWithExistingAccount({ email, organization, requestId });
      if (next) {
        return next as FlowResult;
      }
    } else {
      logger.error("Failed to create user", { error });
    }
  }

  const t = await getTranslations("register");
  return { error: t("errors.couldNotCreateUser") };
}

export type RegisterUserResponse = {
  userId: string;
  sessionId: string;
  factors: Factors | undefined;
};
export async function registerUser(
  command: RegisterUserCommand,
): Promise<{ error: string } | { redirect: string } | { samlData: { url: string; fields: Record<string, string> } }> {
  const t = await getTranslations("register");
  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  const loginSettings = await getLoginSettings({ serviceConfig, organization: command.organization });

  if (!loginSettings) {
    return { error: t("errors.couldNotGetLoginSettings") };
  }

  if (!loginSettings.allowRegister) {
    return { error: t("errors.registerNotAllowed") };
  }

  if (command.password && !loginSettings.allowLocalAuthentication) {
    return { error: t("errors.localAuthenticationNotAllowed") };
  }

  const added = await addUserOrContinue(command);

  if (!("userId" in added)) {
    return added;
  }

  let checkPayload: any = {
    user: { search: { case: "userId", value: added.userId } },
  };

  if (command.password) {
    checkPayload = {
      ...checkPayload,
      password: { password: command.password },
    } as ChecksJson;
  }

  const checks = create(ChecksSchema, checkPayload);

  const result = await createSessionWithRetry({
    checks,
    requestId: command.requestId,
    lifetime: command.password ? loginSettings?.passwordCheckLifetime : undefined,
  }).catch((error) => {
    logger.error("Failed to create session after user creation", { error });
    return null;
  });

  const session = result?.session;

  if (!session || !session.factors?.user) {
    return { error: t("errors.couldNotCreateSession") };
  }

  const userResponse = await getUserByID({ serviceConfig, userId: session.factors.user.id }).catch((error) => {
    logger.error("Failed to get user after session creation", { error });
    return null;
  });

  if (!userResponse?.user) {
    return { error: t("errors.userNotFound") };
  }

  const humanUser = userResponse.user.type.case === "human" ? userResponse.user.type.value : undefined;

  if (!command.password) {
    await setRegistrationProofCookie(session.factors.user.id, session.id);
  }

  // Without a password, the verification continues with the choice of a sign-in method.
  const emailVerificationCheck = await checkEmailVerification(
    session,
    humanUser,
    session.factors.user.organizationId,
    command.requestId,
  );

  if (emailVerificationCheck?.redirect) {
    return emailVerificationCheck;
  }

  if (!command.password) {
    const params = new URLSearchParams({
      loginName: session.factors.user.loginName,
      organization: session.factors.user.organizationId,
    });

    if (command.requestId) {
      params.append("requestId", command.requestId);
    }

    // Without EMAIL_VERIFICATION nobody confirms the address, so the passkey setup needs this proof instead.
    await setUserVerificationCheckCookie(session.factors.user.id);

    return { redirect: "/passkey/set?" + params };
  }

  return completeFlowOrGetUrl(
    command.requestId && session.id
      ? {
          sessionId: session.id,
          requestId: command.requestId,
          organization: session.factors.user.organizationId,
        }
      : {
          loginName: session.factors.user.loginName,
          organization: session.factors.user.organizationId,
        },
    loginSettings?.defaultRedirectUri,
  );
}

type RegisterUserAndLinkToIDPommand = {
  email: string;
  organization: string;
  requestId?: string;
  idpIntent: {
    idpIntentId: string;
    idpIntentToken: string;
  };
  /** only used when the IDP did not provide a user name */
  idpUserName: string;
  flowFingerprint?: string;
};

export type registerUserAndLinkToIDPResponse = {
  userId: string;
  sessionId: string;
  factors: Factors | undefined;
};
export async function registerUserAndLinkToIDP(
  command: RegisterUserAndLinkToIDPommand,
): Promise<{ error: string } | { redirect: string } | { samlData: { url: string; fields: Record<string, string> } }> {
  const t = await getTranslations("register");

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  const loginSettings = await getLoginSettings({ serviceConfig, organization: command.organization });

  if (!loginSettings) {
    return { error: t("errors.couldNotGetLoginSettings") };
  }

  if (!loginSettings.allowRegister) {
    return { error: t("errors.registerNotAllowed") };
  }

  // the intent must belong to an IdP flow started in this browser (login CSRF)
  const bindingIdCookie = await getBindingIdCookie();
  if (!isIdpFlowProofValid(command.flowFingerprint, bindingIdCookie?.value)) {
    logger.warn("IDP flow fingerprint missing or mismatch on registration");
    return { error: t("errors.sessionMismatch") };
  }

  // The external identity to link is read from the intent, which proves the user authenticated at
  // the IDP. The browser only passes the intent id and token, so it can't link another identity.
  const intent = await retrieveIDPIntent({
    serviceConfig,
    id: command.idpIntent.idpIntentId,
    token: command.idpIntent.idpIntentToken,
  }).catch((error) => {
    logger.warn("registerUserAndLinkToIDP: could not retrieve IDP intent", { error });
    return undefined;
  });

  const idpInformation = intent?.idpInformation;

  if (!idpInformation?.idpId || !idpInformation.userId) {
    return { error: t("errors.couldNotLinkIDP") };
  }

  const access = await checkIdpAccess({
    serviceConfig,
    organization: command.organization,
    idpId: idpInformation.idpId,
  });
  if (!access.allowed) {
    logger.warn("registerUserAndLinkToIDP: IDP not active in this organization", { reason: access.error });
    return { error: t("errors.couldNotLinkIDP") };
  }

  const idp = await getIDPByID({ serviceConfig, id: idpInformation.idpId });
  if (!idp?.config?.options?.isCreationAllowed) {
    logger.warn("registerUserAndLinkToIDP: IDP does not allow creating accounts with a typed email");
    return { error: t("errors.registerNotAllowed") };
  }

  // An existing account is not linked: the typed email does not prove that it belongs to this person.
  const added = await addUserOrContinue({
    email: command.email,
    organization: command.organization,
    requestId: command.requestId,
  });

  if (!("userId" in added)) {
    return added;
  }

  const idpLink = await addIDPLink({
    serviceConfig,
    idp: {
      id: idpInformation.idpId,
      userId: idpInformation.userId,
      userName: idpInformation.userName || command.idpUserName,
    },
    userId: added.userId,
  });

  if (!idpLink) {
    return { error: t("errors.couldNotLinkIDP") };
  }

  const session = await createSessionForIdpAndUpdateCookie({
    requestId: command.requestId,
    userId: added.userId, // the user we just created
    idpIntent: command.idpIntent,
    lifetime: loginSettings?.externalLoginCheckLifetime,
  });

  if (!session || !session.factors?.user) {
    return { error: t("errors.couldNotCreateSession") };
  }

  const userResponse = await getUserByID({ serviceConfig, userId: added.userId });
  const humanUser = userResponse.user?.type.case === "human" ? userResponse.user.type.value : undefined;

  // The email was typed, not confirmed by the IdP.
  const emailVerificationCheck = await checkEmailVerification(
    session,
    humanUser,
    session.factors.user.organizationId,
    command.requestId,
  );

  if (emailVerificationCheck?.redirect) {
    return emailVerificationCheck;
  }

  // check if user has MFA methods
  let authMethods;
  if (session.factors?.user?.id) {
    const response = await listAuthenticationMethodTypes({ serviceConfig, userId: session.factors.user.id });
    if (response.authMethodTypes && response.authMethodTypes.length) {
      authMethods = response.authMethodTypes;
    }
  }

  // Always check MFA factors, even if no auth methods are configured
  // This ensures that force MFA settings are respected
  const mfaFactorCheck = await checkMFAFactors(
    serviceConfig,
    session,
    loginSettings,
    authMethods || [], // Pass empty array if no auth methods
    command.organization,
    command.requestId,
  );

  if (mfaFactorCheck?.redirect) {
    return mfaFactorCheck;
  }

  return completeFlowOrGetUrl(
    command.requestId && session.id
      ? {
          sessionId: session.id,
          requestId: command.requestId,
          organization: session.factors.user.organizationId,
        }
      : {
          loginName: session.factors.user.loginName,
          organization: session.factors.user.organizationId,
        },
    loginSettings?.defaultRedirectUri,
  );
}
