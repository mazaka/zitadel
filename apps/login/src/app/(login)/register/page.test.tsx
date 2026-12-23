import { SignInWithIdp } from "@/components/sign-in-with-idp";
import { isValidElement, ReactNode } from "react";
import { expect, test, vi } from "vitest";
import Page from "./page";

vi.mock("@/components/register-form", () => ({ RegisterForm: () => null }));
vi.mock("@/components/sign-in-with-idp", () => ({ SignInWithIdp: () => null }));

vi.mock("@/lib/server/zitadel", () => ({
  getActiveIdentityProviders: vi.fn(async () => ({
    identityProviders: [{ id: "idp1", options: { isAutoCreation: true } }],
  })),
  getBrandingSettings: vi.fn(async () => ({})),
  getDefaultOrg: vi.fn(async () => null),
  getLegalAndSupportSettings: vi.fn(async () => ({})),
  getLoginSettings: vi.fn(async () => ({ allowRegister: true, allowExternalIdp: true, allowLocalAuthentication: true })),
  getPasswordComplexitySettings: vi.fn(async () => ({})),
}));

vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(() => new Headers()),
}));

function findIdpProps(node: ReactNode): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap(findIdpProps);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  return [...(node.type === SignInWithIdp ? [node.props] : []), ...findIdpProps(node.props.children)];
}

test("a cancel at the provider returns from the registration to the login of the organization", async () => {
  const page = await Page({ searchParams: Promise.resolve({ organization: "org1", requestId: "oidc_V2_1" }) });
  expect(findIdpProps(page)).toEqual([
    expect.objectContaining({ postErrorRedirectUrl: "/loginname", organization: "org1", requestId: "oidc_V2_1" }),
  ]);
});
