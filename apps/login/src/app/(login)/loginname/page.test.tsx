import { IdpCancelledNotice } from "@/components/idp-cancelled-notice";
import { Translated } from "@/components/translated";
import { isValidElement, ReactElement, ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";
import Page from "./page";

vi.mock("@/lib/server/zitadel", () => ({
  getActiveIdentityProviders: vi.fn(async () => ({ identityProviders: [] })),
  getBrandingSettings: vi.fn(async () => ({})),
  getDefaultOrg: vi.fn(),
  getLoginSettings: vi.fn(async () => ({})),
}));
vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }));
vi.mock("@/components/sign-in-with-idp", () => ({ SignInWithIdp: () => null }));
vi.mock("@/components/username-form", () => ({ UsernameForm: () => null }));

function findKeys(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(findKeys);
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<{ children?: ReactNode; i18nKey: string; namespace: string }>;
  const own = element.type === Translated ? [`${element.props.namespace}.${element.props.i18nKey}`] : [];
  if (element.type === IdpCancelledNotice) return findKeys(IdpCancelledNotice(element.props as { notice?: string }));
  return [...own, ...findKeys(element.props.children)];
}

const render = async (searchParams: Record<string, string>) =>
  findKeys(await Page({ searchParams: Promise.resolve({ organization: "org1", ...searchParams }) }));

describe("loginname page", () => {
  test("tells that the sign-in was cancelled at the provider", async () => {
    expect(await render({ notice: "idp_cancelled" })).toContain("asncy.idp.cancelled");
  });

  test.each([{}, { notice: "Call 555 to unlock" }])("shows no notice for %o", async (searchParams) => {
    expect(await render(searchParams as Record<string, string>)).toEqual(["loginname.title", "loginname.description"]);
  });
});
