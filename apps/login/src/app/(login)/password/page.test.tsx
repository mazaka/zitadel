import { SignInWithIdp } from "@/components/sign-in-with-idp";
import { loadMostRecentSession } from "@/lib/server/session";
import { getActiveIdentityProviders, getLoginSettings } from "@/lib/server/zitadel";
import { isValidElement, ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Page from "./page";

vi.mock("@/lib/server/zitadel", () => ({
  getActiveIdentityProviders: vi.fn(async () => ({ identityProviders: [{ id: "google" }, { id: "apple" }] })),
  getBrandingSettings: vi.fn(async () => ({})),
  getDefaultOrg: vi.fn(async () => ({ id: "default-org" })),
  getLoginSettings: vi.fn(),
}));
vi.mock("@/lib/server/session", () => ({ loadMostRecentSession: vi.fn() }));
vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }));
vi.mock("@/components/sign-in-with-idp", () => ({ SignInWithIdp: () => null }));
vi.mock("@/components/password-form", () => ({ PasswordForm: () => null }));

function findIdpProps(node: ReactNode): any {
  if (Array.isArray(node)) return node.map(findIdpProps).find(Boolean);
  if (!isValidElement(node)) return undefined;
  const element = node as ReactElement<{ children?: ReactNode }>;
  return element.type === SignInWithIdp ? element.props : findIdpProps(element.props.children);
}

const render = async (searchParams: Record<string, string>) =>
  findIdpProps(await Page({ searchParams: Promise.resolve(searchParams) }));

describe("password page", () => {
  beforeEach(() => {
    vi.mocked(getActiveIdentityProviders).mockClear();
    vi.mocked(loadMostRecentSession).mockResolvedValue(undefined);
    vi.mocked(getLoginSettings).mockResolvedValue({ allowExternalIdp: true } as any);
  });

  test("offers every active IdP of the organization, without a lookup of the user", async () => {
    const props = await render({ loginName: "a@example.com", organization: "org1", requestId: "oidc_1" });

    expect(props).toMatchObject({
      identityProviders: [{ id: "google" }, { id: "apple" }],
      organization: "org1",
      requestId: "oidc_1",
      postErrorRedirectUrl: "/loginname",
      loginHint: "a@example.com",
    });
    expect(getActiveIdentityProviders).toHaveBeenCalledWith(expect.objectContaining({ orgId: "org1" }));
  });

  test("uses the organization of the browser's own session when the URL has none", async () => {
    vi.mocked(loadMostRecentSession).mockResolvedValue({ factors: { user: { organizationId: "org2" } } } as any);
    expect(await render({ loginName: "a@example.com" })).toMatchObject({ organization: "org2" });
  });

  test("offers none without an organization or when external IdPs are not allowed", async () => {
    expect(await render({ loginName: "a@example.com" })).toBeUndefined();

    vi.mocked(getLoginSettings).mockResolvedValue({ allowExternalIdp: false } as any);
    expect(await render({ loginName: "a@example.com", organization: "org1" })).toBeUndefined();
    expect(getActiveIdentityProviders).not.toHaveBeenCalled();
  });
});
