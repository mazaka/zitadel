import { UserAvatar } from "@/components/user-avatar";
import { VerifySuccessContinue } from "@/components/verify-success-continue";
import { isValidElement, ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Page from "./page";

const getUserByID = vi.hoisted(() => vi.fn(async () => ({ user: { preferredLoginName: "victim@example.com" } })));
const loadMostRecentSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/zitadel", () => ({
  getBrandingSettings: vi.fn(async () => ({})),
  getLoginSettings: vi.fn(async () => ({ ignoreUnknownUsernames: true })),
  getUserByID,
  searchUsers: vi.fn(),
}));
vi.mock("@/lib/server/session", () => ({ loadMostRecentSession }));
vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }));

function findElements(node: ReactNode, type: unknown): ReactElement<any>[] {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, type));
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<any>;
  return [...(element.type === type ? [element] : []), ...findElements(element.props?.children, type)];
}

const render = (searchParams: Record<string, string>) => Page({ searchParams: Promise.resolve(searchParams) });

describe("verify success page", () => {
  beforeEach(() => vi.clearAllMocks());

  test("shows nothing about the user behind a userId", async () => {
    const result = await render({ userId: "user-1", requestId: "oidc_1" });

    expect(getUserByID).not.toHaveBeenCalled();
    expect(findElements(result, UserAvatar)).toHaveLength(0);
    expect(findElements(result, VerifySuccessContinue)[0].props.continueUrl).toBe("/loginname?requestId=oidc_1");
  });

  test("continues with the login name the verification passed on", async () => {
    const result = await render({
      userId: "user-1",
      loginName: "me@example.com",
      organization: "org-1",
      requestId: "oidc_1",
    });

    expect(findElements(result, UserAvatar)[0].props.loginName).toBe("me@example.com");
    expect(findElements(result, VerifySuccessContinue)[0].props.continueUrl).toBe(
      "/loginname?loginName=me%40example.com&organization=org-1&requestId=oidc_1",
    );
  });
});
