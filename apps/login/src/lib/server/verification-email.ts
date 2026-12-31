import "server-only";

import { createLogger } from "@/lib/server/logger";
import { mailLinkRequestParams } from "@/lib/server/mail-request-proof";
import { getServiceConfig } from "@/lib/server/service-url";
import { createInviteCode, sendEmailCode } from "@/lib/server/zitadel";
import { headers } from "next/headers";
import { getPublicHostWithProtocol } from "./host";

const logger = createLogger("verify");

async function buildInviteUrlTemplate(hostWithProtocol: string, basePath: string, requestId?: string): Promise<string> {
  return (
    `${hostWithProtocol}${basePath}/verify?code={{.Code}}&userId={{.UserID}}&organization={{.OrgID}}&invite=true` +
    (await mailLinkRequestParams(requestId))
  );
}

type TrySendVerificationCommand = {
  userId: string;
  isInvite: boolean;
  /** only used for the link of an invite, a verification email has none */
  requestId?: string;
};

/**
 * Attempts to send an initial verification email/invite code.
 * Returns `true` if sent successfully, `false` on error (swallowed and logged).
 *
 * The caller decides which user receives the email. It sends to the address stored for that user
 * and returns nothing about the user, and callers must keep it that way: for an invite, the public
 * `resendVerification` action passes on a user ID from the browser and always answers the same.
 */
export async function trySendVerification(command: TrySendVerificationCommand): Promise<boolean> {
  try {
    const _headers = await headers();
    const { serviceConfig } = getServiceConfig(_headers);

    if (command.isInvite) {
      const hostWithProtocol = await getPublicHostWithProtocol(_headers);
      const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

      await createInviteCode({
        serviceConfig,
        userId: command.userId,
        urlTemplate: await buildInviteUrlTemplate(hostWithProtocol, basePath, command.requestId),
      });
    } else {
      await sendEmailCode({ serviceConfig, userId: command.userId });
    }

    logger.info("Verification email sent successfully", { userId: command.userId, isInvite: command.isInvite });
    return true;
  } catch (err) {
    logger.error("Failed to send verification email", { userId: command.userId, isInvite: command.isInvite, error: err });
    return false;
  }
}
