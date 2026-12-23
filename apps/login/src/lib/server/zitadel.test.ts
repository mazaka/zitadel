import { createServiceForHost } from "@/lib/server/service";
import {
  addHumanUser,
  createUser,
  getBrandingSettings,
  getInstanceId,
  startIdentityProviderFlow,
  updateUser,
} from "@/lib/server/zitadel";
import { create } from "@zitadel/client";
import { TextQueryMethod } from "@zitadel/proto/zitadel/object/v2/object_pb";
import { CreateUserRequestSchema, UpdateUserRequestSchema } from "@zitadel/proto/zitadel/user/v2/user_service_pb";
import { getLocale } from "next-intl/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@/lib/server/service", () => ({
  createServiceForHost: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getLocale: vi.fn(),
  getTranslations: vi.fn(() => (key: string) => key),
}));

vi.mock("@/lib/server/fingerprint", () => ({
  getUserAgent: vi.fn(),
}));

describe("addHumanUser", () => {
  const add = vi.fn().mockResolvedValue({ userId: "user123" });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createServiceForHost).mockResolvedValue({ addHumanUser: add } as any);
  });

  test.each(["de", "fr"])("saves the selected %s locale as the user's preferred language", async (locale) => {
    vi.mocked(getLocale).mockResolvedValue(locale);

    await addHumanUser({
      serviceConfig: { baseUrl: "https://api.example.com" },
      email: "user@example.com",
      organization: "test-org",
    });

    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        profile: expect.objectContaining({
          givenName: "-",
          familyName: "-",
          displayName: "-",
          nickName: "",
          preferredLanguage: locale,
        }),
      }),
    );
  });
});

describe("user writes never carry names", () => {
  const createUserMock = vi.fn().mockResolvedValue({ id: "user123" });
  const updateUserMock = vi.fn().mockResolvedValue({});
  const serviceConfig = { baseUrl: "https://api.example.com" };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createServiceForHost).mockResolvedValue({
      createUser: createUserMock,
      updateUser: updateUserMock,
    } as any);
  });

  test("createUser replaces names from an IdP with the placeholder", async () => {
    await createUser({
      serviceConfig,
      request: create(CreateUserRequestSchema, {
        organizationId: "org-1",
        userType: { case: "human", value: { profile: { givenName: "Max", familyName: "Muster", nickName: "maxi" } } },
      }),
    });

    const sent = createUserMock.mock.calls[0][0];
    expect(sent.userType.value.profile).toMatchObject({ givenName: "-", familyName: "-", displayName: "-", nickName: "" });
  });

  test("updateUser drops names from an IdP update", async () => {
    await updateUser({
      serviceConfig,
      request: create(UpdateUserRequestSchema, {
        userId: "u1",
        userType: { case: "human", value: { profile: { givenName: "Max", familyName: "Muster" } } },
      }),
    });

    const sent = updateUserMock.mock.calls[0][0];
    expect(sent.userType.value.profile).toBeUndefined();
  });
});

describe("zitadel queries are case insensitive", () => {
  const serviceConfig = { serviceUrl: "https://api.example.com" } as any;
  let mockCreateServiceForHost: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    const { createServiceForHost } = await import("./service");
    mockCreateServiceForHost = vi.mocked(createServiceForHost);
  });

  describe("getOrgsByDomain", () => {
    test("should look up the organization domain ignoring case", async () => {
      // Regression test for: https://github.com/zitadel/zitadel/issues/12025
      // Domain discovery for "jackson@Example.com" must find the org owning "example.com".
      const listOrganizations = vi.fn().mockResolvedValue({ result: [] });
      mockCreateServiceForHost.mockResolvedValue({ listOrganizations });

      const { getOrgsByDomain } = await import("./zitadel");
      await getOrgsByDomain({ serviceConfig, domain: "Example.com" });

      expect(listOrganizations).toHaveBeenCalledWith(
        {
          queries: [
            {
              query: {
                case: "domainQuery",
                value: { domain: "Example.com", method: TextQueryMethod.EQUALS_IGNORE_CASE },
              },
            },
          ],
        },
        {},
      );
    });
  });

  describe("listUsers", () => {
    test("should search login names ignoring case", async () => {
      const listUsersMock = vi.fn().mockResolvedValue({ result: [], details: {} });
      mockCreateServiceForHost.mockResolvedValue({ listUsers: listUsersMock });

      const { listUsers } = await import("./zitadel");
      await listUsers({ serviceConfig, loginName: "Jackson@Example.com" });

      const { queries } = listUsersMock.mock.calls[0][0];
      expect(queries[0].query.case).toBe("loginNameQuery");
      expect(queries[0].query.value.method).toBe(TextQueryMethod.EQUALS_IGNORE_CASE);
    });

    test("should search user names and emails ignoring case", async () => {
      const listUsersMock = vi.fn().mockResolvedValue({ result: [], details: {} });
      mockCreateServiceForHost.mockResolvedValue({ listUsers: listUsersMock });

      const { listUsers } = await import("./zitadel");
      await listUsers({ serviceConfig, userName: "Jackson", email: "Jackson@Example.com" });

      const { queries } = listUsersMock.mock.calls[0][0];
      const orQueries = queries[0].query.value.queries;
      const methods = orQueries.map((q: any) => q.query.value.method);
      expect(orQueries.map((q: any) => q.query.case)).toEqual(["userNameQuery", "emailQuery"]);
      expect(methods).toEqual([TextQueryMethod.EQUALS_IGNORE_CASE, TextQueryMethod.EQUALS_IGNORE_CASE]);
    });
  });
});

describe("startIdentityProviderFlow", () => {
  const serviceConfig = {
    baseUrl: "https://api.example.com",
    instanceHost: "instance.example.com",
    publicHost: "login.example.com",
  };
  let startIdentityProviderIntent: ReturnType<typeof vi.fn>;
  let getSecuritySettings: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    const { createServiceForHost } = await import("@/lib/server/service");
    startIdentityProviderIntent = vi.fn().mockResolvedValue({
      nextStep: { case: "authUrl", value: "https://idp.example.com/auth" },
    });
    getSecuritySettings = vi.fn().mockResolvedValue({});
    vi.mocked(createServiceForHost).mockResolvedValue({ startIdentityProviderIntent, getSecuritySettings } as any);
  });

  test("forwards the login hint to the API", async () => {
    const result = await startIdentityProviderFlow({
      serviceConfig,
      idpId: "idp123",
      urls: {
        successUrl: "https://login.example.com/success",
        failureUrl: "https://login.example.com/failure",
        loginHint: "user@example.com",
      },
    });

    expect(result).toEqual({ url: "https://idp.example.com/auth" });
    expect(startIdentityProviderIntent).toHaveBeenCalledWith({
      idpId: "idp123",
      content: {
        case: "urls",
        value: {
          successUrl: "https://login.example.com/success",
          failureUrl: "https://login.example.com/failure",
          loginHint: "user@example.com",
        },
      },
    });
  });

  test("drops a login hint the API would reject instead of failing the IdP flow", async () => {
    const loginHint = "a".repeat(201);

    const result = await startIdentityProviderFlow({
      serviceConfig,
      idpId: "idp123",
      urls: { successUrl: "https://login.example.com/success", failureUrl: "https://login.example.com/failure", loginHint },
    });

    expect(result).toEqual({ url: "https://idp.example.com/auth" });
    expect(startIdentityProviderIntent).toHaveBeenCalledWith({
      idpId: "idp123",
      content: {
        case: "urls",
        value: { successUrl: "https://login.example.com/success", failureUrl: "https://login.example.com/failure" },
      },
    });
  });

  test("does not set an empty login hint", async () => {
    await startIdentityProviderFlow({
      serviceConfig,
      idpId: "idp123",
      urls: {
        successUrl: "https://login.example.com/success",
        failureUrl: "https://login.example.com/failure",
        loginHint: "",
      },
    });

    const value = startIdentityProviderIntent.mock.calls[0][0].content.value;
    expect(value).not.toHaveProperty("loginHint");
  });

  test("has the API check the public host before starting the flow without it", async () => {
    await startIdentityProviderFlow({
      serviceConfig,
      idpId: "idp123",
      urls: { successUrl: "https://login.example.com/success", failureUrl: "https://login.example.com/failure" },
    });

    // the check sends the public host, the intent itself must not (it would change the IdP callback URL)
    expect(vi.mocked(createServiceForHost).mock.calls.map(([, config]) => config.publicHost)).toEqual([
      "login.example.com",
      "",
    ]);
    // the check is its own call to the settings service, a cached result would not be checked by the API
    expect(vi.mocked(createServiceForHost).mock.calls.map(([service]) => service.typeName)).toEqual([
      "zitadel.settings.v2.SettingsService",
      "zitadel.user.v2.UserService",
    ]);
    expect(getSecuritySettings).toHaveBeenCalledTimes(1);
    expect(getSecuritySettings.mock.invocationCallOrder[0]).toBeLessThan(
      startIdentityProviderIntent.mock.invocationCallOrder[0],
    );
  });

  test("does not start the flow when the API rejects the public host", async () => {
    getSecuritySettings.mockRejectedValue(new Error("public domain not trusted"));

    await expect(
      startIdentityProviderFlow({
        serviceConfig: { ...serviceConfig, publicHost: "other.example" },
        idpId: "idp123",
        urls: { successUrl: "https://other.example/success", failureUrl: "https://other.example/failure" },
      }),
    ).rejects.toThrow();

    expect(startIdentityProviderIntent).not.toHaveBeenCalled();
  });

  test.each([
    ["success", { successUrl: "https://other.example/success", failureUrl: "https://login.example.com/failure" }],
    ["failure", { successUrl: "https://login.example.com/success", failureUrl: "https://other.example/failure" }],
    ["missing", { successUrl: "https://login.example.com/success" }],
  ])("rejects a %s URL that is not on the public host of the request", async (_name, urls) => {
    await expect(startIdentityProviderFlow({ serviceConfig, idpId: "idp123", urls })).rejects.toThrow();

    expect(getSecuritySettings).not.toHaveBeenCalled();
    expect(startIdentityProviderIntent).not.toHaveBeenCalled();
  });

  test("rejects when the request has no public host", async () => {
    await expect(
      startIdentityProviderFlow({
        serviceConfig: { baseUrl: "https://api.example.com" },
        idpId: "idp123",
        urls: { successUrl: "https://login.example.com/success", failureUrl: "https://login.example.com/failure" },
      }),
    ).rejects.toThrow("No public host");

    expect(getSecuritySettings).not.toHaveBeenCalled();
    expect(startIdentityProviderIntent).not.toHaveBeenCalled();
  });

  // the URLs are built from the public host, so both sides of the comparison would point to other.example
  test.each([
    ["a user part", "login.example.com:@other.example", "https://login.example.com:@other.example"],
    ["a backslash", "other.example\\.login.example.com", "https://other.example\\.login.example.com"],
    ["a path", "login.example.com/x", "https://login.example.com/x"],
    ["a list", "login.example.com, other.example", "https://login.example.com"],
  ])("rejects a public host with %s", async (_name, publicHost, origin) => {
    await expect(
      startIdentityProviderFlow({
        serviceConfig: { ...serviceConfig, publicHost },
        idpId: "idp123",
        urls: { successUrl: `${origin}/success`, failureUrl: `${origin}/failure` },
      }),
    ).rejects.toThrow("not a plain host");

    expect(getSecuritySettings).not.toHaveBeenCalled();
    expect(startIdentityProviderIntent).not.toHaveBeenCalled();
  });

  test("accepts a public host in upper case and with the default port", async () => {
    const result = await startIdentityProviderFlow({
      serviceConfig: { ...serviceConfig, publicHost: "LOGIN.example.com:443" },
      idpId: "idp123",
      urls: { successUrl: "https://login.example.com/success", failureUrl: "https://login.example.com/failure" },
    });

    expect(result).toEqual({ url: "https://idp.example.com/auth" });
  });

  test("accepts a localhost public host with a port over http", async () => {
    const result = await startIdentityProviderFlow({
      serviceConfig: { ...serviceConfig, publicHost: "localhost:3000" },
      idpId: "idp123",
      urls: { successUrl: "http://localhost:3000/success", failureUrl: "http://localhost:3000/failure" },
    });

    expect(result).toEqual({ url: "https://idp.example.com/auth" });
  });
});

describe("getBrandingSettings cache", () => {
  const getBranding = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    getBranding.mockImplementation(async () => ({ settings: { primaryColor: "#000" } }));
    vi.mocked(createServiceForHost).mockResolvedValue({ getBrandingSettings: getBranding } as any);
  });

  const config = (publicHost: string) => ({
    baseUrl: "https://api.example.com",
    instanceHost: "instance.example.com",
    publicHost,
  });

  test("caches per public host, because asset URLs carry the host", async () => {
    await getBrandingSettings({ serviceConfig: config("a.example.com"), organization: "branding-org-1" });
    await getBrandingSettings({ serviceConfig: config("b.example.com"), organization: "branding-org-1" });
    expect(getBranding).toHaveBeenCalledTimes(2);
  });

  test("reuses the entry for the same host and organization", async () => {
    await getBrandingSettings({ serviceConfig: config("a.example.com"), organization: "branding-org-2" });
    await getBrandingSettings({ serviceConfig: config("a.example.com"), organization: "branding-org-2" });
    expect(getBranding).toHaveBeenCalledTimes(1);
  });

  test("many hosts do not evict other cached settings", async () => {
    const getLogin = vi.fn(async () => ({ details: { resourceOwner: "instance-1" } }));
    vi.mocked(createServiceForHost).mockResolvedValue({
      getBrandingSettings: getBranding,
      getLoginSettings: getLogin,
    } as any);
    const serviceConfig = { baseUrl: "https://api.example.com", instanceHost: "flush.example.com" };

    await getInstanceId({ serviceConfig });
    for (let i = 0; i < 150; i++) {
      await getBrandingSettings({ serviceConfig: config(`h${i}.example.com`), organization: "branding-org-3" });
    }
    await getInstanceId({ serviceConfig });

    expect(getLogin).toHaveBeenCalledTimes(1);
  });
});
