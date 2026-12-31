import "server-only";

import { hasValidRegistrationProofCookie } from "@/lib/asncy/registration-proof";
import { createLogger } from "@/lib/server/logger";
import { hasVerifiedPrimaryFactor, resolveMostRecentSession } from "@/lib/server/session";
import { listAuthenticationMethodTypes } from "@/lib/server/zitadel";
import { timestampDate } from "@zitadel/client";
import { Session } from "@zitadel/proto/zitadel/session/v2/session_pb";

const logger = createLogger("own-session");

export type OwnSession =
  { session: Session; userId: string; reason?: undefined } | { session?: undefined; reason: "none" | "lookup_failed" };

type ResolveOwnSessionParams = {
  serviceConfig: Parameters<typeof resolveMostRecentSession>[0]["serviceConfig"];
  loginName?: string;
  organization?: string;
};

function isExpired(session: Session): boolean {
  return !!session.expirationDate && timestampDate(session.expirationDate) <= new Date();
}

/**
 * Returns the session of the login name in this browser if it comes from a sign-in or from the
 * registration of the user. A session created from a login name alone does not count.
 *
 * Callers must act on the returned `userId`, never on a user ID sent by the browser.
 */
export async function resolveOwnSession({
  serviceConfig,
  loginName,
  organization,
}: ResolveOwnSessionParams): Promise<OwnSession> {
  // without a login name, the most recent session could belong to another account of this browser
  if (!loginName) {
    return { reason: "none" };
  }

  const { session, reason } = await resolveMostRecentSession(
    { serviceConfig, sessionParams: { loginName, organization } },
    "own_session",
  );

  if (!session) {
    return { reason: reason === "session_lookup_failed" ? "lookup_failed" : "none" };
  }

  const userId = session.factors?.user?.id;
  if (!userId) {
    return { reason: "none" };
  }

  if (hasVerifiedPrimaryFactor(session).valid) {
    return { session, userId };
  }

  if (isExpired(session) || !(await hasValidRegistrationProofCookie(userId, session.id))) {
    return { reason: "none" };
  }

  // Whoever sets up a sign-in method takes over the account, the registration then proves nothing anymore.
  try {
    const { authMethodTypes } = await listAuthenticationMethodTypes({ serviceConfig, userId });
    return authMethodTypes.length === 0 ? { session, userId } : { reason: "none" };
  } catch (error) {
    logger.error("Could not load the authentication methods", { userId, error });
    return { reason: "lookup_failed" };
  }
}

/** The verification page without a login name: it shows how to continue and is the same for every account. */
export function signInRequiredUrl({ organization, requestId }: { organization?: string; requestId?: string }): string {
  const params = new URLSearchParams();
  if (organization) {
    params.set("organization", organization);
  }
  if (requestId) {
    params.set("requestId", requestId);
  }
  return `/verify?${params}`;
}
