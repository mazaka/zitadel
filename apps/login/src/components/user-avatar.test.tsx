import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { UserAvatar } from "./user-avatar";

vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));

describe("UserAvatar", () => {
  afterEach(cleanup);

  test("shows the login name and never the display name", () => {
    const { container } = render(<UserAvatar loginName="max@example.com" displayName="Max Muster" showDropdown={false} />);
    expect(container.textContent).toContain("max@example.com");
    expect(container.textContent).not.toContain("Max Muster");
  });

  test("never shows the name placeholder", () => {
    const { container } = render(<UserAvatar loginName="admin" displayName="-" showDropdown={false} />);
    expect(container.textContent).not.toContain("-");
  });
});
