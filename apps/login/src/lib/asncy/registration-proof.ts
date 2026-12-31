import "server-only";

import { getBindingIdCookie, getOrSetBindingId, setBrowserCookie } from "@/lib/server/fingerprint";
import { createSignedProof, isSignedProofValid } from "@/lib/server/signed-proof";
import { cookies } from "next/headers";

export const REGISTRATION_COOKIE = "registration";
export const REGISTRATION_MAX_AGE_SECONDS = 24 * 60 * 60;

/**
 * Remembers that this browser registered the user of the session. The session of a registration
 * without a password has no verified factor, so nothing else tells it apart from a session that
 * was only created from a login name.
 */
export async function setRegistrationProofCookie(userId: string, sessionId: string): Promise<void> {
  const bindingId = await getOrSetBindingId();

  await setBrowserCookie(
    REGISTRATION_COOKIE,
    createSignedProof("registration", [userId, sessionId, bindingId], REGISTRATION_MAX_AGE_SECONDS),
    REGISTRATION_MAX_AGE_SECONDS,
  );
}

export async function hasValidRegistrationProofCookie(userId: string, sessionId: string): Promise<boolean> {
  const proof = (await cookies()).get(REGISTRATION_COOKIE)?.value;
  const bindingId = (await getBindingIdCookie())?.value;

  return isSignedProofValid("registration", proof, [userId, sessionId, bindingId]);
}
