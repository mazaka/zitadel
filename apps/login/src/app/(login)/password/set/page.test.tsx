import { SetPasswordForm } from "@/components/set-password-form";
import { SignInNotice } from "@/components/sign-in-notice";
import { isValidElement, ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import Page from "./page";

const getUserByID = vi.hoisted(() => vi.fn());
const loadMostRecentSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/zitadel", () => ({
  getBrandingSettings: vi.fn(async () => ({})),
  getDefaultOrg: vi.fn(async () => ({ id: "default-org" })),
  getLoginSettings: vi.fn(async () => ({})),
  getPasswordComplexitySettings: vi.fn(async () => ({ minLength: BigInt(8) })),
  getUserByID,
}));
vi.mock("@/lib/server/session", () => ({ loadMostRecentSession }));
vi.mock("@/lib/server/service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }));
vi.mock("@/lib/server/mail-request-proof", () => ({
  resolveMailLinkRequestId: vi.fn(async ({ requestId }) => requestId),
}));
vi.mock("@/components/set-password-form", () => ({ SetPasswordForm: () => null }));

function findElements(node: ReactNode, type: unknown): ReactElement<any>[] {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, type));
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<any>;
  return [...(element.type === type ? [element] : []), ...findElements(element.props?.children, type)];
}

const serialize = (node: unknown) => JSON.stringify(node, (_, value) => (typeof value === "bigint" ? `${value}` : value));
const render = (searchParams: Record<string, string>) => Page({ searchParams: Promise.resolve(searchParams) });

describe("set password page", () => {
  beforeEach(() => vi.clearAllMocks());

  test("ignores user ID and code of the URL", async () => {
    const result = await render({ loginName: "me@example.com", organization: "org-1", userId: "user-2", code: "K7Q2ZX" });

    const [form] = findElements(result, SetPasswordForm);
    expect(form.props).toMatchObject({ loginName: "me@example.com", organization: "org-1", codeRequired: true });
    expect(form.props.userId).toBeUndefined();
    expect(serialize(result)).not.toMatch(/user-2|K7Q2ZX/);
    expect(getUserByID).not.toHaveBeenCalled();
  });

  test("shows the same notice for every user ID without a login name", async () => {
    const base = { organization: "org-1", requestId: "oidc_1" };
    const plain = await render(base);
    const withUser = await render({ ...base, userId: "user-1", code: "K7Q2ZX" });

    expect(serialize(withUser)).toBe(serialize(plain));
    expect(findElements(plain, SetPasswordForm)).toEqual([]);
    expect(findElements(plain, SignInNotice)[0].props).toEqual({
      message: "passwordReset",
      organization: "org-1",
      requestId: "oidc_1",
    });
    expect(getUserByID).not.toHaveBeenCalled();
  });

  test("takes the user of the running session for the first password", async () => {
    loadMostRecentSession.mockResolvedValue({ factors: { user: { id: "user-1", loginName: "me@example.com" } } });

    const result = await render({ loginName: "me@example.com", initial: "true" });

    expect(findElements(result, SetPasswordForm)[0].props).toMatchObject({ userId: "user-1", codeRequired: false });
  });
});
