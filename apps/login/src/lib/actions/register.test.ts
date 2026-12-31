import { registerUser, registerUserAndLinkToIDP } from "@/lib/actions/register";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@/lib/server/zitadel", () => ({
  addHumanUser: vi.fn(),
  addIDPLink: vi.fn(),
  getActiveIdentityProviders: vi.fn(),
  getIDPByID: vi.fn(),
  getLoginSettings: vi.fn(),
  getUserByID: vi.fn(),
  listAuthenticationMethodTypes: vi.fn(),
  retrieveIDPIntent: vi.fn(),
}));

vi.mock("@/lib/server/session-cookie", () => ({
  createSessionAndUpdateCookie: vi.fn(),
  createSessionForIdpAndUpdateCookie: vi.fn(),
}));

vi.mock("@/lib/actions/flow", () => ({
  completeFlowOrGetUrl: vi.fn(),
}));

vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));

vi.mock("@/lib/server/verification-check", () => ({
  setUserVerificationCheckCookie: vi.fn(),
}));

vi.mock("@/lib/asncy/registration-proof", () => ({
  setRegistrationProofCookie: vi.fn(),
}));

vi.mock("@/lib/server/verify-helper", () => ({
  checkEmailVerification: vi.fn(),
  checkMFAFactors: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

// fphg: the registration must come from the browser that started the IdP flow
vi.mock("@/lib/server/fingerprint", () => ({
  getBindingIdCookie: vi.fn(async () => ({ value: "binding-id" })),
}));

vi.mock("@/lib/server/idp-flow-proof", () => ({
  isIdpFlowProofValid: vi.fn(() => true),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(() => new Headers()),
}));

const command = {
  email: "new@example.com",
  organization: "org-1",
  idpIntent: { idpIntentId: "intent-1", idpIntentToken: "intent-token-1" },
  idpUserName: "typed-name",
};

describe("registerUserAndLinkToIDP", () => {
  let zitadel: any;
  let cookieHelpers: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    zitadel = vi.mocked(await import("@/lib/server/zitadel"));
    cookieHelpers = vi.mocked(await import("@/lib/server/session-cookie"));

    zitadel.getLoginSettings.mockResolvedValue({ allowRegister: true, allowExternalIdp: true });
    zitadel.getActiveIdentityProviders.mockResolvedValue({
      identityProviders: [{ id: "idp-from-intent" }, { id: "idp-1" }],
    });
    zitadel.getIDPByID.mockResolvedValue({ config: { options: { isCreationAllowed: true } } });
    zitadel.addHumanUser.mockResolvedValue({ userId: "new-user" });
    zitadel.addIDPLink.mockResolvedValue({});
    cookieHelpers.createSessionForIdpAndUpdateCookie.mockResolvedValue(undefined);
  });

  test("links the external identity from the intent, not identity fields from the request", async () => {
    zitadel.retrieveIDPIntent.mockResolvedValue({
      idpInformation: { idpId: "idp-from-intent", userId: "external-user-from-intent", userName: "intent-name" },
    });

    // a direct POST can still send the fields the action used to accept
    await registerUserAndLinkToIDP({ ...command, idpId: "victim-idp", idpUserId: "victim-external-user" } as any);

    expect(zitadel.retrieveIDPIntent).toHaveBeenCalledWith(
      expect.objectContaining({ id: "intent-1", token: "intent-token-1" }),
    );
    expect(zitadel.addIDPLink).toHaveBeenCalledWith(
      expect.objectContaining({
        idp: { id: "idp-from-intent", userId: "external-user-from-intent", userName: "intent-name" },
        userId: "new-user",
      }),
    );
  });

  test("uses the typed user name only when the IDP provided none", async () => {
    zitadel.retrieveIDPIntent.mockResolvedValue({
      idpInformation: { idpId: "idp-1", userId: "external-user", userName: "" },
    });

    await registerUserAndLinkToIDP(command);

    expect(zitadel.addIDPLink).toHaveBeenCalledWith(
      expect.objectContaining({ idp: { id: "idp-1", userId: "external-user", userName: "typed-name" } }),
    );
  });

  test("creates no user when the intent can't be retrieved", async () => {
    zitadel.retrieveIDPIntent.mockRejectedValue(new Error("invalid intent token"));

    const res = await registerUserAndLinkToIDP(command);

    expect(res).toEqual({ error: "errors.couldNotLinkIDP" });
    expect(zitadel.addHumanUser).not.toHaveBeenCalled();
    expect(zitadel.addIDPLink).not.toHaveBeenCalled();
  });

  test("creates no account when the IDP does not allow a typed email", async () => {
    zitadel.retrieveIDPIntent.mockResolvedValue({
      idpInformation: { idpId: "idp-1", userId: "external-user", userName: "" },
    });
    zitadel.getIDPByID.mockResolvedValue({ config: { options: { isCreationAllowed: false, isAutoCreation: true } } });

    const res = await registerUserAndLinkToIDP({ ...command, email: "someone-else@example.com" });

    expect(res).toEqual({ error: "errors.registerNotAllowed" });
    expect(zitadel.getIDPByID).toHaveBeenCalledWith(expect.objectContaining({ id: "idp-1" }));
    expect(zitadel.addHumanUser).not.toHaveBeenCalled();
    expect(zitadel.addIDPLink).not.toHaveBeenCalled();
  });

  test("the typed email has to be verified before the sign-in continues", async () => {
    const { checkEmailVerification } = await import("@/lib/server/verify-helper");
    const { completeFlowOrGetUrl } = await import("@/lib/actions/flow");
    zitadel.retrieveIDPIntent.mockResolvedValue({
      idpInformation: { idpId: "idp-1", userId: "external-user", userName: "" },
    });
    cookieHelpers.createSessionForIdpAndUpdateCookie.mockResolvedValue({
      id: "session-1",
      factors: { user: { id: "new-user", loginName: "new@example.com", organizationId: "org-1" } },
    });
    zitadel.getUserByID.mockResolvedValue({ user: { type: { case: "human", value: {} } } });
    vi.mocked(checkEmailVerification).mockResolvedValueOnce({ redirect: "/verify?loginName=new" });

    expect(await registerUserAndLinkToIDP(command)).toEqual({ redirect: "/verify?loginName=new" });
    expect(completeFlowOrGetUrl).not.toHaveBeenCalled();
  });
});

describe("registerUser without a password", () => {
  let checkEmailVerification: any;
  let setUserVerificationCheckCookie: any;
  const withoutPassword = { email: "new@example.com", organization: "org-1", requestId: "oidc_1" };

  beforeEach(async () => {
    vi.clearAllMocks();
    const zitadel: any = await import("@/lib/server/zitadel");
    const cookieHelpers: any = await import("@/lib/server/session-cookie");
    checkEmailVerification = vi.mocked((await import("@/lib/server/verify-helper")).checkEmailVerification);
    setUserVerificationCheckCookie = (await import("@/lib/server/verification-check")).setUserVerificationCheckCookie;

    zitadel.getLoginSettings.mockResolvedValue({ allowRegister: true, allowLocalAuthentication: true });
    zitadel.addHumanUser.mockResolvedValue({ userId: "new-user" });
    zitadel.getUserByID.mockResolvedValue({ user: { type: { case: "human", value: {} } } });
    cookieHelpers.createSessionAndUpdateCookie.mockResolvedValue({
      session: {
        id: "session-1",
        factors: { user: { id: "new-user", loginName: "new@example.com", organizationId: "org-1" } },
      },
    });
  });

  test("leads to the email verification first and proves nothing yet", async () => {
    checkEmailVerification.mockResolvedValueOnce({ redirect: "/verify?loginName=new" });

    expect(await registerUser(withoutPassword)).toEqual({ redirect: "/verify?loginName=new" });
    expect(setUserVerificationCheckCookie).not.toHaveBeenCalled();
  });

  test("remembers the registration before the email verification starts", async () => {
    const { setRegistrationProofCookie } = await import("@/lib/asncy/registration-proof");
    checkEmailVerification.mockResolvedValueOnce({ redirect: "/verify?loginName=new" });

    await registerUser(withoutPassword);

    expect(setRegistrationProofCookie).toHaveBeenCalledWith("new-user", "session-1");
    expect(vi.mocked(setRegistrationProofCookie).mock.invocationCallOrder[0]).toBeLessThan(
      checkEmailVerification.mock.invocationCallOrder[0],
    );
  });

  test("a registration with a password needs no proof, its session has a verified factor", async () => {
    const { setRegistrationProofCookie } = await import("@/lib/asncy/registration-proof");
    checkEmailVerification.mockResolvedValueOnce({ redirect: "/verify?loginName=new" });

    await registerUser({ ...withoutPassword, password: "secret" });

    expect(setRegistrationProofCookie).not.toHaveBeenCalled();
  });

  test("leads to the passkey setup when emails are not verified", async () => {
    checkEmailVerification.mockResolvedValueOnce(undefined);

    const res: any = await registerUser(withoutPassword);

    expect(res.redirect).toMatch(/^\/passkey\/set\?/);
    expect(setUserVerificationCheckCookie).toHaveBeenCalledWith("new-user");
  });
});
