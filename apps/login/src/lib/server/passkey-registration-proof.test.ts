import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  createPasskeyRegistrationProof,
  isPasskeyRegistrationProofValid,
  PASSKEY_REGISTRATION_PROOF_MAX_AGE_SECONDS,
} from "./passkey-registration-proof";
import { createSignedProof } from "./signed-proof";

const browser = vi.hoisted(() => ({ bindingId: "browser-1" as string | undefined }));

vi.mock("@/lib/server/fingerprint", () => ({
  getOrSetBindingId: vi.fn(async () => browser.bindingId),
  getBindingIdCookie: vi.fn(async () => (browser.bindingId ? { value: browser.bindingId } : undefined)),
}));

describe("passkey registration proof", () => {
  beforeEach(() => {
    vi.stubEnv("ZITADEL_SESSION_COOKIE_SECRET", "test-secret-with-at-least-32-characters");
    browser.bindingId = "browser-1";
  });

  test("is valid for the same user, passkey and browser only", async () => {
    const proof = await createPasskeyRegistrationProof("user-1", "passkey-1");

    expect(await isPasskeyRegistrationProofValid(proof, "user-1", "passkey-1")).toBe(true);
    expect(await isPasskeyRegistrationProofValid(proof, "user-2", "passkey-1")).toBe(false);
    expect(await isPasskeyRegistrationProofValid(proof, "user-1", "passkey-2")).toBe(false);
    expect(await isPasskeyRegistrationProofValid(undefined, "user-1", "passkey-1")).toBe(false);

    browser.bindingId = "browser-2";
    expect(await isPasskeyRegistrationProofValid(proof, "user-1", "passkey-1")).toBe(false);
    browser.bindingId = undefined;
    expect(await isPasskeyRegistrationProofValid(proof, "user-1", "passkey-1")).toBe(false);
  });

  test("expires and can't be replaced by a proof for another purpose", async () => {
    const fields = ["user-1", "passkey-1", "browser-1"];
    const expired = Date.now() - (PASSKEY_REGISTRATION_PROOF_MAX_AGE_SECONDS + 1) * 1000;
    const old = createSignedProof("passkey-registration", fields, PASSKEY_REGISTRATION_PROOF_MAX_AGE_SECONDS, expired);
    const other = createSignedProof("verification-check", fields, 300);

    expect(await isPasskeyRegistrationProofValid(old, "user-1", "passkey-1")).toBe(false);
    expect(await isPasskeyRegistrationProofValid(other, "user-1", "passkey-1")).toBe(false);
  });
});
