import Link from "next/link";
import { redirect } from "next/navigation";
import { isValidElement, ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Page from "./page";

vi.mock("@/lib/server/zitadel", () => ({
  getBrandingSettings: vi.fn(async () => ({})),
  getLoginSettings: vi.fn(async () => ({})),
  getUserByID: vi.fn(async () => undefined),
  listAuthenticationMethodTypes: vi.fn(async () => ({ authMethodTypes: [] })),
}));

vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(() => new Headers()),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
}));

function findLinks(node: ReactNode): { href: string }[] {
  if (Array.isArray(node)) return node.flatMap(findLinks);
  if (!isValidElement<{ children?: ReactNode; href: string }>(node)) return [];
  return [...(node.type === Link ? [node.props] : []), ...findLinks(node.props.children)];
}

const render = (searchParams: Record<string, string>) =>
  Page({ searchParams: Promise.resolve(searchParams), params: Promise.resolve({ provider: "oidc" }) });

describe("idp failure page", () => {
  beforeEach(() => {
    vi.mocked(redirect).mockClear();
  });

  test.each(["access_denied", "user_cancelled_authorize"])(
    "cancel (%s) redirects back to the login with organization and requestId",
    async (error) => {
      await expect(
        render({ error, postErrorRedirectUrl: "/loginname", organization: "org1", requestId: "oidc_V2_1" }),
      ).rejects.toThrow("NEXT_REDIRECT");
      expect(redirect).toHaveBeenCalledWith("/loginname?requestId=oidc_V2_1&organization=org1");
    },
  );

  test("cancel without an allowed postErrorRedirectUrl stays on the page", async () => {
    const links = findLinks(await render({ error: "access_denied", postErrorRedirectUrl: "https://evil.example" }));
    expect(redirect).not.toHaveBeenCalled();
    expect(links).toEqual([]);
  });

  test("other errors show a back link instead of redirecting", async () => {
    const links = findLinks(
      await render({ error: "server_error", postErrorRedirectUrl: "/loginname", organization: "org1" }),
    );
    expect(redirect).not.toHaveBeenCalled();
    expect(links.map((l) => l.href)).toEqual(["/loginname?organization=org1"]);
  });

  test("no back link without postErrorRedirectUrl", async () => {
    expect(findLinks(await render({ error: "server_error" }))).toEqual([]);
  });
});
