import { getActiveIdentityProviders, getLoginSettings } from "@/lib/server/zitadel";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { checkIdpAccess, decideAutoLink } from "./idp-policy";

vi.mock("@/lib/server/zitadel", () => ({
  getActiveIdentityProviders: vi.fn(),
  getLoginSettings: vi.fn(),
}));

const serviceConfig = { baseUrl: "https://api.example.com" };

describe("checkIdpAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getLoginSettings).mockResolvedValue({ allowExternalIdp: true, allowRegister: true } as any);
    vi.mocked(getActiveIdentityProviders).mockResolvedValue({ identityProviders: [{ id: "idp1" }] } as any);
  });

  test.each([undefined, ""])("no organization (%s) is rejected without asking Zitadel", async (organization) => {
    expect(await checkIdpAccess({ serviceConfig, organization, idpId: "idp1" })).toEqual({
      allowed: false,
      error: "no_organization_context",
    });
    expect(getLoginSettings).not.toHaveBeenCalled();
  });

  test.each([true, false])("active IdP is allowed and reports allowRegister=%s", async (allowRegister) => {
    vi.mocked(getLoginSettings).mockResolvedValue({ allowExternalIdp: true, allowRegister } as any);
    expect(await checkIdpAccess({ serviceConfig, organization: "org1", idpId: "idp1" })).toEqual({
      allowed: true,
      allowRegister,
    });
    expect(getActiveIdentityProviders).toHaveBeenCalledWith({ serviceConfig, orgId: "org1" });
  });

  test.each([
    ["external IdPs are off", { allowExternalIdp: false }, [{ id: "idp1" }]],
    ["login settings are missing", undefined, [{ id: "idp1" }]],
    ["another IdP is active", { allowExternalIdp: true }, [{ id: "idp2" }]],
    ["no IdP is active", { allowExternalIdp: true }, undefined],
  ])("rejected when %s", async (_name, settings, identityProviders) => {
    vi.mocked(getLoginSettings).mockResolvedValue(settings as any);
    vi.mocked(getActiveIdentityProviders).mockResolvedValue({ identityProviders } as any);
    expect(await checkIdpAccess({ serviceConfig, organization: "org1", idpId: "idp1" })).toEqual({
      allowed: false,
      error: "validation_failed",
    });
  });

  test("a failing request is not treated as allowed", async () => {
    vi.mocked(getActiveIdentityProviders).mockRejectedValue(new Error("unavailable"));
    await expect(checkIdpAccess({ serviceConfig, organization: "org1", idpId: "idp1" })).rejects.toThrow();
  });
});

describe("decideAutoLink", () => {
  test.each([
    [true, true, "link"],
    [true, false, "link"],
    [false, false, "link_and_verify"],
    [false, true, "refuse_unverified"],
  ])("verified=%s, auth methods=%s -> %s", (emailVerified, hasAuthMethods, expected) => {
    expect(decideAutoLink({ emailVerified, hasAuthMethods })).toBe(expected);
  });
});
