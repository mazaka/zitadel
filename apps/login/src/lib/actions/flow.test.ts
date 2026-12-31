import { completeFlowOrGetUrl } from "@/lib/actions/flow";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/server/auth-flow", () => ({ completeAuthFlow: vi.fn() }));

describe("completeFlowOrGetUrl", () => {
  afterEach(() => vi.restoreAllMocks());

  test.each([
    { loginName: "max@zitadel.com", organization: "org-1" },
    { loginName: "max@zitadel.com", organization: "org-1", requestId: "device_1" },
  ])("keeps the login name in the URL, but not in the log", async (command) => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );

    const result = await completeFlowOrGetUrl(command);

    expect(result).toEqual({ redirect: expect.stringContaining("loginName=max%40zitadel.com") });
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(logged).not.toMatch(/max(@|%40)zitadel/);
  });
});
