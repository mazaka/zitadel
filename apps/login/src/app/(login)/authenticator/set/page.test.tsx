import { IdpCancelledNotice } from "@/components/idp-cancelled-notice";
import { isValidElement, ReactElement, ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";
import Page from "./page";

vi.mock("@/lib/server/zitadel", () => ({
  getActiveIdentityProviders: vi.fn(async () => ({ identityProviders: [] })),
  getBrandingSettings: vi.fn(async () => ({})),
  getLoginSettings: vi.fn(async () => ({})),
  getSession: vi.fn(),
  getUserByID: vi.fn(async () => ({ user: { type: { case: "human", value: {} } } })),
  listAuthenticationMethodTypes: vi.fn(async () => ({ authMethodTypes: [] })),
}));
vi.mock("@/lib/server/cookies", () => ({ getSessionCookieById: vi.fn() }));
vi.mock("@/lib/server/session", () => ({
  loadMostRecentSession: vi.fn(async () => ({
    id: "session-1",
    factors: { user: { id: "user-1", loginName: "me@example.com", organizationId: "org-1" } },
  })),
}));
vi.mock("@/lib/server/verify-helper", () => ({ checkUserVerification: vi.fn(async () => true) }));
vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }));
vi.mock("@/components/sign-in-with-idp", () => ({ SignInWithIdp: () => null }));
vi.mock("@/components/choose-authenticator-to-setup", () => ({ ChooseAuthenticatorToSetup: () => null }));

function findElements(node: ReactNode, type: unknown): ReactElement<any>[] {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, type));
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<any>;
  return [...(element.type === type ? [element] : []), ...findElements(element.props?.children, type)];
}

describe("authenticator set page", () => {
  test("passes the notice of a cancelled sign-in on", async () => {
    const result = await Page({ searchParams: Promise.resolve({ loginName: "me@example.com", notice: "idp_cancelled" }) });

    expect(findElements(result, IdpCancelledNotice).map((element) => element.props.notice)).toEqual(["idp_cancelled"]);
  });
});
