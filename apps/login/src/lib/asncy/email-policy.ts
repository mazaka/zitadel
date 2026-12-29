import "server-only";

import { User } from "@zitadel/proto/zitadel/user/v2/user_pb";

export function isEmailVerificationRequired(): boolean {
  return process.env.EMAIL_VERIFICATION === "true";
}

/**
 * Wer eine fremde Adresse registriert, darf auf dem Konto nichts hinterlegen, was die spätere
 * Übernahme durch die echte Person („Passwort zurücksetzen“) überlebt.
 */
export function needsEmailVerification(user: Pick<User, "type"> | undefined): boolean {
  if (!isEmailVerificationRequired()) return false;

  const human = user?.type?.case === "human" ? user.type.value : undefined;
  return !human?.email?.isVerified;
}
