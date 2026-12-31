import { timestampFromDate } from "@zitadel/client";
import { AuthenticationMethodType } from "@zitadel/proto/zitadel/user/v2/user_service_pb";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { resolveOwnSession, signInRequiredUrl } from "./own-session";
import { REGISTRATION_COOKIE, REGISTRATION_MAX_AGE_SECONDS, setRegistrationProofCookie } from "./registration-proof";

const browser = vi.hoisted(() => ({ bindingId: "binding-1" as string | undefined, cookies: new Map<string, string>() }));
const resolveMostRecentSession = vi.hoisted(() => vi.fn());
const listAuthenticationMethodTypes = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => (browser.cookies.has(name) ? { value: browser.cookies.get(name) } : undefined),
  })),
}));
vi.mock("@/lib/server/fingerprint", () => ({
  getBindingIdCookie: vi.fn(async () => (browser.bindingId ? { value: browser.bindingId } : undefined)),
  getOrSetBindingId: vi.fn(async () => browser.bindingId),
  setBrowserCookie: vi.fn(async (name: string, value: string) => browser.cookies.set(name, value)),
}));
vi.mock("@/lib/server/zitadel", () => ({ listAuthenticationMethodTypes }));
vi.mock("@/lib/server/session", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server/session")>("@/lib/server/session");
  return { hasVerifiedPrimaryFactor: actual.hasVerifiedPrimaryFactor, resolveMostRecentSession };
});

const past = timestampFromDate(new Date(Date.now() - 60_000));
const future = timestampFromDate(new Date(Date.now() + 60_000));
const user = { id: "user-1", loginName: "me@example.com", organizationId: "org-1" };
const params = { serviceConfig: {} as any, loginName: "me@example.com", organization: "org-1" };

function sessionWith(factors: object, expirationDate = future) {
  const session = { id: "session-1", factors: { user, ...factors }, expirationDate };
  resolveMostRecentSession.mockResolvedValue({ session });
  return session;
}

describe("resolveOwnSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ZITADEL_SERVICE_USER_TOKEN", "service-user-token");
    browser.bindingId = "binding-1";
    browser.cookies.clear();
    listAuthenticationMethodTypes.mockResolvedValue({ authMethodTypes: [] });
  });

  test.each([
    ["password", { password: { verifiedAt: past } }],
    ["external identity", { intent: { verifiedAt: past } }],
    ["passkey", { webAuthN: { verifiedAt: past, userVerified: true } }],
  ])("accepts a session with a verified %s", async (_, factors) => {
    const session = sessionWith(factors);

    expect(await resolveOwnSession(params)).toEqual({ session, userId: "user-1" });
    expect(resolveMostRecentSession.mock.calls[0][0].sessionParams).toEqual({
      loginName: "me@example.com",
      organization: "org-1",
    });
  });

  test("rejects an expired session, also with a proof of the registration", async () => {
    await setRegistrationProofCookie("user-1", "session-1");
    sessionWith({ password: { verifiedAt: past } }, past);

    expect(await resolveOwnSession(params)).toEqual({ reason: "none" });
  });

  test("rejects a session that only knows the login name", async () => {
    sessionWith({});

    expect(await resolveOwnSession(params)).toEqual({ reason: "none" });
  });

  test("needs a login name and looks up no other session", async () => {
    sessionWith({ password: { verifiedAt: past } });

    expect(await resolveOwnSession({ ...params, loginName: undefined })).toEqual({ reason: "none" });
    expect(resolveMostRecentSession).not.toHaveBeenCalled();
  });

  test("tells a missing session apart from a failed lookup", async () => {
    resolveMostRecentSession.mockResolvedValueOnce({ reason: "cookie_missing" });
    expect(await resolveOwnSession(params)).toEqual({ reason: "none" });

    resolveMostRecentSession.mockResolvedValueOnce({ reason: "session_lookup_failed" });
    expect(await resolveOwnSession(params)).toEqual({ reason: "lookup_failed" });
  });

  describe("registration without a password", () => {
    test("accepts the session of the registration", async () => {
      await setRegistrationProofCookie("user-1", "session-1");
      const session = sessionWith({});

      expect(await resolveOwnSession(params)).toEqual({ session, userId: "user-1" });
    });

    test.each([
      ["another session", "user-1", "session-2"],
      ["another user", "user-2", "session-1"],
    ])("rejects a proof of %s", async (_, userId, sessionId) => {
      await setRegistrationProofCookie(userId, sessionId);
      sessionWith({});

      expect(await resolveOwnSession(params)).toEqual({ reason: "none" });
    });

    test.each(["binding-2", undefined])("rejects a proof in another browser (%s)", async (bindingId) => {
      await setRegistrationProofCookie("user-1", "session-1");
      browser.bindingId = bindingId;
      sessionWith({});

      expect(await resolveOwnSession(params)).toEqual({ reason: "none" });
    });

    test("rejects a proof that has expired or was altered", async () => {
      sessionWith({});
      vi.useFakeTimers({ now: Date.now() - (REGISTRATION_MAX_AGE_SECONDS + 1) * 1000 });
      await setRegistrationProofCookie("user-1", "session-1");
      vi.useRealTimers();
      expect(await resolveOwnSession(params)).toEqual({ reason: "none" });

      browser.cookies.set(REGISTRATION_COOKIE, "v1.9999999999.forged");
      expect(await resolveOwnSession(params)).toEqual({ reason: "none" });
    });

    test("rejects the proof as soon as the user has a sign-in method", async () => {
      await setRegistrationProofCookie("user-1", "session-1");
      sessionWith({});
      listAuthenticationMethodTypes.mockResolvedValue({ authMethodTypes: [AuthenticationMethodType.PASSWORD] });

      expect(await resolveOwnSession(params)).toEqual({ reason: "none" });
    });

    test("reports a failed lookup of the sign-in methods", async () => {
      await setRegistrationProofCookie("user-1", "session-1");
      sessionWith({});
      listAuthenticationMethodTypes.mockRejectedValue(new Error("unavailable"));

      expect(await resolveOwnSession(params)).toEqual({ reason: "lookup_failed" });
    });
  });
});

test("signInRequiredUrl keeps community and request only", () => {
  expect(signInRequiredUrl({ organization: "org-1", requestId: "oidc_1", loginName: "me@example.com" } as any)).toBe(
    "/verify?organization=org-1&requestId=oidc_1",
  );
});
