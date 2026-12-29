import "server-only";

import { getBindingIdCookie, getOrSetBindingId } from "@/lib/server/fingerprint";
import { createSignedProof, isSignedProofValid } from "@/lib/server/signed-proof";

export const PASSKEY_REGISTRATION_PROOF_MAX_AGE_SECONDS = 3600; // 1 hour

/**
 * Proves that an emailed code authorized this passkey registration in this browser. Without it, anyone
 * who knows a user id could complete a registration started earlier for that user.
 */
export async function createPasskeyRegistrationProof(userId: string, passkeyId: string): Promise<string> {
  const bindingId = await getOrSetBindingId();
  return createSignedProof(
    "passkey-registration",
    [userId, passkeyId, bindingId],
    PASSKEY_REGISTRATION_PROOF_MAX_AGE_SECONDS,
  );
}

export async function isPasskeyRegistrationProofValid(
  value: string | undefined,
  userId: string,
  passkeyId: string,
): Promise<boolean> {
  const bindingIdCookie = await getBindingIdCookie();
  return isSignedProofValid("passkey-registration", value, [userId, passkeyId, bindingIdCookie?.value]);
}
