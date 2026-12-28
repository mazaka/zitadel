import Link from "next/link";
import { isValidElement, ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";
import Page from "./page";

vi.mock("@/lib/server/zitadel", () => ({
  getBrandingSettings: vi.fn(async () => ({})),
}));

vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(() => new Headers()),
}));

function findLinks(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(findLinks);
  if (!isValidElement<{ children?: ReactNode; href: string }>(node)) return [];
  return [...(node.type === Link ? [node.props.href] : []), ...findLinks(node.props.children)];
}

const render = (searchParams: Record<string, string>) =>
  Page({ searchParams: Promise.resolve(searchParams), params: Promise.resolve({ provider: "google" }) });

describe("idp linking-failed page", () => {
  test("leads back to the login with organization and requestId", async () => {
    const page = await render({
      error: "validation_failed",
      postErrorRedirectUrl: "/loginname",
      organization: "org1",
      requestId: "oidc_V2_1",
    });
    expect(findLinks(page)).toEqual(["/loginname?requestId=oidc_V2_1&organization=org1"]);
  });

  test("leads back to the setup page with the session of the linking flow", async () => {
    const page = await render({
      error: "session_invalid",
      postErrorRedirectUrl: "/authenticator/set",
      linkToSessionId: "session1",
    });
    expect(findLinks(page)).toEqual(["/authenticator/set?sessionId=session1"]);
  });

  test.each([undefined, "https://evil.example"])("no link for the target %s", async (postErrorRedirectUrl) => {
    expect(findLinks(await render({ error: "x", ...(postErrorRedirectUrl && { postErrorRedirectUrl }) }))).toEqual([]);
  });

  test("never shows the error code", async () => {
    const text = JSON.stringify(await render({ error: "session_mismatch" }), (key, value) =>
      key === "_owner" ? undefined : value,
    );
    expect(text).not.toContain("session_mismatch");
  });
});
