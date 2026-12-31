import "server-only";

import { sendLoginname } from "@/lib/actions/loginname";
import { createLogger } from "@/lib/server/logger";
import { Code, ConnectError } from "@zitadel/client";

const logger = createLogger("existing-account");

// The core translates its error keys. The login sends no language, so the text is English.
const ACCOUNT_EXISTS_MESSAGES = ["Errors.User.AlreadyExists", "User already exists"];

/**
 * Whether creating an account failed because the organization already has one with this user name.
 * The code alone is not enough: the core also reports other database errors as AlreadyExists.
 */
export function isAccountExistsError(error: unknown): boolean {
  return (
    error instanceof ConnectError &&
    error.code === Code.AlreadyExists &&
    ACCOUNT_EXISTS_MESSAGES.some((message) => error.rawMessage.includes(message))
  );
}

type ExistingAccountCommand = {
  email: string;
  organization: string;
  requestId?: string;
};

/**
 * Continues like a sign-in with this address. Takes no password on purpose: one typed for a new
 * account must not be tried on an existing one.
 */
export async function continueWithExistingAccount({
  email,
  organization,
  requestId,
}: ExistingAccountCommand): Promise<Awaited<ReturnType<typeof sendLoginname>> | undefined> {
  try {
    return await sendLoginname({ loginName: email, organization, requestId });
  } catch (error) {
    logger.error("Could not continue with the existing account", {
      grpcCode: error instanceof ConnectError ? error.code : undefined,
    });
    return undefined;
  }
}
