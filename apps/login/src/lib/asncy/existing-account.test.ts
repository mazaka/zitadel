import { continueWithExistingAccount, isAccountExistsError } from "@/lib/asncy/existing-account";
import { Code, ConnectError } from "@zitadel/client";
import { PasskeysType } from "@zitadel/proto/zitadel/settings/v2/login_settings_pb";
import { AuthenticationMethodType as Method } from "@zitadel/proto/zitadel/user/v2/user_service_pb";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

vi.mock("next-intl/server", () => ({ getTranslations: vi.fn(async () => (key: string) => key) }));

vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));

vi.mock("@/lib/server/zitadel", () => ({
  getActiveIdentityProviders: vi.fn(),
  getIDPByID: vi.fn(),
  getLoginSettings: vi.fn(),
  getOrgsByDomain: vi.fn(),
  listAuthenticationMethodTypes: vi.fn(),
  listIDPLinks: vi.fn(),
  searchUsers: vi.fn(),
  startIdentityProviderFlow: vi.fn(),
}));

vi.mock("@/lib/server/session-cookie", () => ({ createSessionAndUpdateCookie: vi.fn() }));

vi.mock("@/lib/server/fingerprint", () => ({ addIdpFlowProof: vi.fn() }));

vi.mock("@/lib/server/verification-email", () => ({ trySendVerification: vi.fn() }));

describe("isAccountExistsError", () => {
  test.each([
    ["the error key", new ConnectError("Errors.User.AlreadyExists (V3-DKcYh)", Code.AlreadyExists), true],
    ["the English text", new ConnectError("User already exists (V3-DKcYh)", Code.AlreadyExists), true],
    ["another database error", new ConnectError("An internal error occurred (V3-DKcYh)", Code.AlreadyExists), false],
    ["another code", new ConnectError("User already exists", Code.Unavailable), false],
    ["another kind of error", new Error("User already exists"), false],
  ])("%s", (_name, error, expected) => {
    expect(isAccountExistsError(error)).toBe(expected);
  });
});

// runs the real sendLoginname: the registration has to end where a sign-in with the address ends
describe("continueWithExistingAccount", () => {
  const command = { email: "known@example.com", organization: "org-1", requestId: "oidc_1" };
  const query = "loginName=known%40example.com&requestId=oidc_1&organization=org-1";
  let zitadel: any;
  let createSession: any;
  let trySendVerification: any;

  const account = (methods: Method[], isVerified = true) => {
    zitadel.searchUsers.mockResolvedValue({
      result: [
        {
          userId: "user-1",
          preferredLoginName: "known@example.com",
          loginNames: ["known@example.com"],
          details: { resourceOwner: "org-1" },
          type: { case: "human", value: { email: { email: "known@example.com", isVerified } } },
        },
      ],
    });
    zitadel.listAuthenticationMethodTypes.mockResolvedValue({ authMethodTypes: methods });
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubEnv("EMAIL_VERIFICATION", "true");
    zitadel = await import("@/lib/server/zitadel");
    createSession = (await import("@/lib/server/session-cookie")).createSessionAndUpdateCookie;
    trySendVerification = (await import("@/lib/server/verification-email")).trySendVerification;
    zitadel.getLoginSettings.mockResolvedValue({
      ignoreUnknownUsernames: true,
      allowLocalAuthentication: true,
      allowRegister: true,
      passkeysType: PasskeysType.ALLOWED,
    });
    createSession.mockResolvedValue({
      session: {
        id: "session-1",
        factors: { user: { id: "user-1", loginName: "known@example.com", organizationId: "org-1" } },
      },
    });
  });

  test.each([
    ["a password", [Method.PASSWORD], true],
    ["a password, unconfirmed address", [Method.PASSWORD], false],
    ["an external provider only", [Method.IDP], true],
    ["no sign-in method (open invitation)", [], false],
    ["a passkey, unconfirmed address", [Method.PASSKEY], false],
  ])("leads to the password page: %s", async (_name, methods, isVerified) => {
    account(methods, isVerified);

    expect(await continueWithExistingAccount(command)).toEqual({ redirect: `/password?${query}` });
    expect(createSession).not.toHaveBeenCalled();
    expect(trySendVerification).not.toHaveBeenCalled();
    expect(zitadel.startIdentityProviderFlow).not.toHaveBeenCalled();
  });

  test("leads to the password page while the search does not know the account yet", async () => {
    zitadel.searchUsers.mockResolvedValue({ result: [] });

    expect(await continueWithExistingAccount(command)).toEqual({ redirect: `/password?${query}` });
    expect(createSession).not.toHaveBeenCalled();
  });

  test.each([
    ["only a passkey", [Method.PASSKEY], ""],
    ["a passkey and a password", [Method.PASSKEY, Method.PASSWORD], "&altPassword=true"],
  ])("leads to the passkey page: %s", async (_name, methods, suffix) => {
    account(methods);

    expect(await continueWithExistingAccount(command)).toEqual({ redirect: `/passkey?${query}${suffix}` });
    expect(trySendVerification).not.toHaveBeenCalled();
  });

  test("returns nothing when the core fails", async () => {
    zitadel.searchUsers.mockRejectedValue(new ConnectError("unavailable", Code.Unavailable));

    expect(await continueWithExistingAccount(command)).toBeUndefined();
  });
});
