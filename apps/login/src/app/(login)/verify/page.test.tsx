import { UserAvatar } from "@/components/user-avatar";
import { VerifyForm } from "@/components/verify-form";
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
vi.mock("@/lib/server/mail-request-proof", () => ({ resolveMailLinkRequestId: vi.fn() }));
vi.mock("@/components/verify-form", () => ({ VerifyForm: () => null }));

function findElements(node: ReactNode, type: unknown): ReactElement<any>[] {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, type));
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<any>;
  return [...(element.type === type ? [element] : []), ...findElements(element.props?.children, type)];
}

const render = (searchParams: Record<string, string>) => Page({ searchParams: Promise.resolve(searchParams) });
const names = (result: ReactNode) => findElements(result, UserAvatar).map((avatar) => avatar.props.loginName);

describe("verify page", () => {
  beforeEach(() => vi.clearAllMocks());

  test("shows nothing about the user behind a userId", async () => {
    const result = await render({ userId: "user-1", code: "code", organization: "org-1" });

    expect(getUserByID).not.toHaveBeenCalled();
    expect(names(result)).toEqual([]);
    expect(findElements(result, VerifyForm)[0].props).toMatchObject({ userId: "user-1", code: "code" });
  });

  test("shows the login name of the running sign-in", async () => {
    loadMostRecentSession.mockResolvedValue({ factors: { user: { id: "user-1", loginName: "me@example.com" } } });

    const result = await render({ loginName: "me@example.com", organization: "org-1" });

    expect(names(result)).toEqual(["me@example.com"]);
    expect(findElements(result, VerifyForm)[0].props.userId).toBe("user-1");
  });
});
