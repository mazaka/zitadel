"use server";

import { completeFlowOrGetUrl } from "@/lib/actions/flow";
import { updateOrCreateSession } from "@/lib/actions/session";
import { getSessionCookieById } from "@/lib/server/cookies";
import { getSetupAuthorizationError } from "@/lib/server/enrollment-guard";
import { getPublicHost } from "@/lib/server/host";
import { createLogger } from "@/lib/server/logger";
import { createPasskeyRegistrationProof, isPasskeyRegistrationProofValid } from "@/lib/server/passkey-registration-proof";
import { getServiceConfig } from "@/lib/server/service-url";
import { createSessionAndUpdateCookie } from "@/lib/server/session-cookie";
import { checkEmailVerification } from "@/lib/server/verify-helper";
import {
  createPasskeyRegistrationLink,
  getLoginSettings,
  getSession,
  getUserByID,
  registerPasskey,
  verifyPasskeyRegistration as zitadelVerifyPasskeyRegistration,
} from "@/lib/server/zitadel";
import { Code, ConnectError } from "@connectrpc/connect";
import { create } from "@zitadel/client";
import { Checks, ChecksSchema, GetSessionResponse } from "@zitadel/proto/zitadel/session/v2/session_service_pb";
import { UserState } from "@zitadel/proto/zitadel/user/v2/user_pb";
import {
  RegisterPasskeyResponse,
  VerifyPasskeyRegistrationRequestSchema,
} from "@zitadel/proto/zitadel/user/v2/user_service_pb";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { userAgent } from "next/server";

const logger = createLogger("passkeys");

type VerifyPasskeyCommand = {
  passkeyId: string;
  passkeyName?: string;
  publicKeyCredential: any;
  sessionId?: string;
  userId?: string;
  /** from registerPasskeyLink, required without a sessionId */
  registrationProof?: string;
};

type RegisterPasskeyCommand = {
  sessionId?: string;
  userId?: string;
  code?: string;
  codeId?: string;
};

async function linkInvalid(): Promise<{ error: string }> {
  const t = await getTranslations("passkey");
  return { error: t("set.errors.linkInvalid") };
}

/**
 * Lets the sign-in continue after the passkey registration. Only call it once the emailed code was
 * accepted. The code is used up by then, so a failure must not stop the registration.
 */
async function startSessionAfterCode(userId: string): Promise<void> {
  try {
    await createSessionAndUpdateCookie({
      checks: create(ChecksSchema, { user: { search: { case: "userId", value: userId } } }),
      requestId: undefined,
    });
  } catch (error) {
    logger.warn("Could not create a session after the passkey code was accepted", {
      userId,
      grpcCode: error instanceof ConnectError ? error.code : undefined,
    });
  }
}

export async function registerPasskeyLink(
  command: RegisterPasskeyCommand,
): Promise<(RegisterPasskeyResponse & { registrationProof?: string }) | { error: string }> {
  if (!command.sessionId && !command.userId) {
    return { error: "Either sessionId or userId must be provided" };
  }

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);
  const host = getPublicHost(_headers);

  let session: GetSessionResponse | undefined;
  let currentUserId: string | undefined = undefined;
  let registerCode: { id: string; code: string } | undefined = undefined;

  if (command.sessionId) {
    // Session-based flow (existing logic)
    const sessionCookie = await getSessionCookieById({ sessionId: command.sessionId });

    if (!sessionCookie) {
      return { error: "Could not get session cookie" };
    }

    session = await getSession({ serviceConfig, sessionId: sessionCookie.id, sessionToken: sessionCookie.token });

    if (!session?.session?.factors?.user?.id) {
      return { error: "Could not determine user from session" };
    }

    currentUserId = session.session.factors.user.id;

    const enrollmentError = await getSetupAuthorizationError({
      serviceConfig,
      session: session.session,
      userId: currentUserId,
      method: "passkey",
    });

    if (enrollmentError) {
      return { error: enrollmentError };
    }

    // Generate registration code if not provided
    if (command.code && command.codeId) {
      registerCode = {
        id: command.codeId,
        code: command.code,
      };
    } else {
      const codeResponse = await createPasskeyRegistrationLink({ serviceConfig, userId: currentUserId });

      if (!codeResponse?.code?.code) {
        return { error: "Could not create registration link" };
      }

      registerCode = codeResponse.code;
    }
  } else if (command.userId && command.code && command.codeId) {
    currentUserId = command.userId;
    registerCode = {
      id: command.codeId,
      code: command.code,
    };

    // An unknown user gets the answer of a wrong code. So does a deactivated or locked one: the core
    // would accept the code, and the passkey would work once the account is active again.
    const userResponse = await getUserByID({ serviceConfig, userId: currentUserId }).catch((error) => {
      if (error instanceof ConnectError && error.code === Code.NotFound) {
        return undefined;
      }
      throw error;
    });

    if (userResponse?.user?.state !== UserState.ACTIVE) {
      return linkInvalid();
    }
  }

  if (!registerCode) {
    throw new Error("Missing code in response");
  }

  const [hostname] = host.split(":");

  if (!hostname) {
    throw new Error("Could not get hostname");
  }

  if (!currentUserId) {
    throw new Error("Could not determine user");
  }

  try {
    const registration = await registerPasskey({
      serviceConfig,
      userId: currentUserId,
      code: registerCode,
      domain: hostname,
    });
    if (command.sessionId) {
      return registration;
    }

    const registrationProof = await createPasskeyRegistrationProof(currentUserId, registration.passkeyId);
    await startSessionAfterCode(currentUserId);
    return { ...registration, registrationProof };
  } catch (error) {
    // With an emailed code, InvalidArgument means the code is wrong, used already or expired:
    // the server uses up the code when a registration starts.
    if (!command.sessionId && error instanceof ConnectError && error.code === Code.InvalidArgument) {
      return linkInvalid();
    }
    throw error;
  }
}

export async function verifyPasskeyRegistration(command: VerifyPasskeyCommand) {
  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  if (!command.sessionId && !command.userId) {
    throw new Error("Either sessionId or userId must be provided");
  }

  // if no name is provided, try to generate one from the user agent
  let passkeyName = command.passkeyName;
  if (!passkeyName) {
    const headersList = await headers();
    const userAgentStructure = { headers: headersList };
    const { browser, device, os } = userAgent(userAgentStructure);

    passkeyName = `${device.vendor ?? ""} ${device.model ?? ""}${
      device.vendor || device.model ? ", " : ""
    }${os.name}${os.name ? ", " : ""}${browser.name}`;
  }

  let loginName: string | undefined;
  let currentUserId: string;

  if (command.sessionId) {
    // Session-based flow
    const sessionCookie = await getSessionCookieById({
      sessionId: command.sessionId,
    });

    if (!sessionCookie) {
      throw new Error("Could not get session cookie");
    }

    const session = await getSession({ serviceConfig, sessionId: sessionCookie.id, sessionToken: sessionCookie.token });
    const userId = session?.session?.factors?.user?.id;

    if (!userId) {
      throw new Error("Could not get session");
    }

    // Same check as registerPasskeyLink: completing the registration must not be possible from a
    // session that may not add a passkey. The userId flow below is the emailed code flow, where
    // the proof shows that the code authorized the registration that is being completed.
    const setupError = await getSetupAuthorizationError({
      serviceConfig,
      session: session.session!,
      userId,
      method: "passkey",
    });
    if (setupError) {
      return { error: setupError };
    }

    currentUserId = userId;
    loginName = session?.session?.factors?.user?.loginName;
  } else {
    // UserId-based flow
    currentUserId = command.userId!;

    if (!(await isPasskeyRegistrationProofValid(command.registrationProof, currentUserId, command.passkeyId))) {
      logger.warn("Passkey registration proof missing or mismatch");
      const t = await getTranslations("passkey");
      return { error: t("set.errors.linkInvalid") };
    }

    // Verify user exists
    const userResponse = await getUserByID({ serviceConfig, userId: currentUserId });

    if (!userResponse || !userResponse.user) {
      throw new Error("User not found");
    }

    loginName = userResponse.user.preferredLoginName;
  }

  const response = await zitadelVerifyPasskeyRegistration({
    serviceConfig,
    request: create(VerifyPasskeyRegistrationRequestSchema, {
      passkeyId: command.passkeyId,
      publicKeyCredential: command.publicKeyCredential,
      passkeyName,
      userId: currentUserId,
    }),
  });

  return { ...response, loginName };
}

type SendPasskeyCommand = {
  loginName?: string;
  sessionId?: string;
  organization?: string;
  checks?: Checks;
  requestId?: string;
};

export async function sendPasskey(command: SendPasskeyCommand) {
  let { loginName, sessionId, organization, checks, requestId } = command;

  const t = await getTranslations("passkey");

  const result = await updateOrCreateSession({
    loginName,
    sessionId,
    organization,
    checks,
    requestId,
  });

  if (result.error) {
    // try to interpret validation errors as translation keys if possible, or fallback to generic
    // For now returning the error string directly as key or default
    // a lost session cannot be retried, the caller offers to restart the sign-in
    return "sessionLost" in result ? { error: result.error, sessionLost: true } : { error: result.error };
  }

  // transformation to partial session for compatibility
  const session = {
    id: result.sessionId,
    factors: result.factors,
    // @ts-ignore
    challenges: result.challenges,
  };

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);
  const loginSettings = await getLoginSettings({ serviceConfig, organization });

  const userId = session?.factors?.user?.id;
  if (!userId) {
    return { error: t("verify.errors.couldNotFindSession") };
  }

  let userResponse;
  try {
    userResponse = await getUserByID({ serviceConfig, userId });
  } catch (error) {
    logger.error("Error fetching user by ID:", { error });
    return { error: t("verify.errors.couldNotGetUser") };
  }

  if (!userResponse.user) {
    return { error: t("verify.errors.userNotFound") };
  }

  const humanUser = userResponse.user.type.case === "human" ? userResponse.user.type.value : undefined;

  const emailVerificationCheck = await checkEmailVerification(session as any, humanUser, organization, requestId);

  if (emailVerificationCheck?.redirect) {
    return emailVerificationCheck;
  }

  let redirectResult;
  if (requestId && session.id) {
    redirectResult = await completeFlowOrGetUrl(
      {
        sessionId: session.id,
        requestId: requestId,
        organization: organization,
      },
      loginSettings?.defaultRedirectUri,
    );
  } else if (session?.factors?.user?.loginName) {
    redirectResult = await completeFlowOrGetUrl(
      {
        loginName: session.factors.user.loginName,
        organization: organization,
      },
      loginSettings?.defaultRedirectUri,
    );
  }

  // Check if we got a valid redirect result
  if (redirectResult && typeof redirectResult === "object") {
    return redirectResult;
  }

  // Fallback error if we couldn't determine where to redirect
  return { error: t("verify.errors.couldNotDetermineRedirect") };
}
