import { Translated } from "@/components/translated";
import { getUserByID } from "@/lib/server/zitadel";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isValidElement, ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Page from "./page";

vi.mock("@/lib/server/zitadel", () => ({
  getBrandingSettings: vi.fn(async () => ({})),
  getUserByID: vi.fn(async () => ({ user: { preferredLoginName: "someone@example.com" } })),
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

function findKeys(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(findKeys);
  if (!isValidElement<{ children?: ReactNode; i18nKey: string; namespace: string }>(node)) return [];
  const own = node.type === Translated ? [`${node.props.namespace}.${node.props.i18nKey}`] : [];
  return [...own, ...findKeys(node.props.children)];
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
      expect(redirect).toHaveBeenCalledWith("/loginname?requestId=oidc_V2_1&organization=org1&notice=idp_cancelled");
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

  test.each([
    ["account_unverified", "asncy.idp.accountUnverified", "idp.loginError.description"],
    ["validation_failed", "idp.loginError.description", "asncy.idp.accountUnverified"],
    ["Your account is locked, call 555", "idp.loginError.description", "asncy.idp.accountUnverified"],
  ])("%s shows a translated message and never the code itself", async (error, shown, hidden) => {
    const page = await render({ error });
    expect(findKeys(page)).toContain(shown);
    expect(findKeys(page)).not.toContain(hidden);
    expect(JSON.stringify(page, (key, value) => (key === "_owner" ? undefined : value))).not.toContain(error);
  });

  test("a userId in the URL reveals nothing about that user", async () => {
    const page = await render({ error: "server_error", userId: "user-of-someone-else" });
    expect(getUserByID).not.toHaveBeenCalled();
    expect(JSON.stringify(page, (key, value) => (key === "_owner" ? undefined : value))).not.toContain(
      "someone@example.com",
    );
  });

  test("no back link without postErrorRedirectUrl", async () => {
    expect(findLinks(await render({ error: "server_error" }))).toEqual([]);
  });
});
