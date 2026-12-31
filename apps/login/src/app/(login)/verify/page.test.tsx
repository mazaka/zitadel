import { Alert } from "@/components/alert";
import { SignInNotice } from "@/components/sign-in-notice";
import { UserAvatar } from "@/components/user-avatar";
import { VerifyForm } from "@/components/verify-form";
import { isValidElement, ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Page from "./page";

const getUserByID = vi.hoisted(() => vi.fn());
const searchUsers = vi.hoisted(() => vi.fn());
const loadMostRecentSession = vi.hoisted(() => vi.fn());
const resolveOwnSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/zitadel", () => ({
  getBrandingSettings: vi.fn(async () => ({})),
  getLoginSettings: vi.fn(async () => ({ ignoreUnknownUsernames: true })),
  getUserByID,
  searchUsers,
}));
vi.mock("@/lib/asncy/own-session", () => ({ resolveOwnSession }));
vi.mock("@/lib/server/session", () => ({
  loadMostRecentSession,
  SESSION_RESOLUTION_MESSAGE_KEYS: { session_lookup_failed: "sessionResolution.lookupFailed" },
}));
vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }));
vi.mock("@/lib/server/mail-request-proof", () => ({
  resolveMailLinkRequestId: vi.fn(async ({ requestId }) => requestId),
}));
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
  beforeEach(() => {
    vi.clearAllMocks();
    resolveOwnSession.mockResolvedValue({ reason: "none" });
  });

  test("asks for the code with an own session, without user ID and code of the URL", async () => {
    resolveOwnSession.mockResolvedValue({
      session: { factors: { user: { id: "user-1", loginName: "me@example.com" } } },
      userId: "user-1",
    });

    const result = await render({ loginName: "me@example.com", organization: "org-1", userId: "user-2", code: "code" });

    expect(names(result)).toEqual(["me@example.com"]);
    expect(findElements(result, SignInNotice)).toEqual([]);
    const [form] = findElements(result, VerifyForm);
    expect(form.props).toMatchObject({ loginName: "me@example.com", organization: "org-1", isInvite: false, submit: false });
    expect(form.props.userId).toBeUndefined();
    expect(form.props.code).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("user-2");
  });

  test("shows the same notice for every user without an own session", async () => {
    const base = { organization: "org-1", requestId: "oidc_1" };
    const variants: Record<string, string>[] = [
      {},
      { userId: "user-1", code: "code" },
      { userId: "unknown" },
      { loginName: "a@example.com" },
    ];
    const results = await Promise.all(variants.map((extra) => render({ ...base, ...extra })));

    for (const result of results) {
      expect(JSON.stringify(result)).toBe(JSON.stringify(results[0]));
      expect(findElements(result, SignInNotice)[0].props).toEqual({
        message: "verify",
        organization: "org-1",
        requestId: "oidc_1",
      });
      expect(findElements(result, VerifyForm)).toEqual([]);
      expect(names(result)).toEqual([]);
    }
    expect(getUserByID).not.toHaveBeenCalled();
    expect(searchUsers).not.toHaveBeenCalled();
  });

  test("shows an error when the session could not be loaded", async () => {
    resolveOwnSession.mockResolvedValue({ reason: "lookup_failed" });

    const result = await render({ loginName: "me@example.com" });

    expect(findElements(result, Alert)).toHaveLength(1);
    expect(findElements(result, SignInNotice)).toEqual([]);
    expect(findElements(result, VerifyForm)).toEqual([]);
  });

  describe("invite", () => {
    test("shows nothing about the user behind a userId and needs no session", async () => {
      const result = await render({ userId: "user-1", code: "code", organization: "org-1", invite: "true" });

      expect(resolveOwnSession).not.toHaveBeenCalled();
      expect(getUserByID).not.toHaveBeenCalled();
      expect(names(result)).toEqual([]);
      expect(findElements(result, VerifyForm)[0].props).toMatchObject({ userId: "user-1", code: "code", isInvite: true });
    });

    test("shows the login name of the running sign-in", async () => {
      loadMostRecentSession.mockResolvedValue({ factors: { user: { id: "user-1", loginName: "me@example.com" } } });

      const result = await render({ loginName: "me@example.com", organization: "org-1", invite: "true" });

      expect(names(result)).toEqual(["me@example.com"]);
      expect(findElements(result, VerifyForm)[0].props.userId).toBe("user-1");
    });
  });
});
