import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { VerifyForm } from "./verify-form";

const { push, replace } = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  usePathname: () => "/verify",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/lib/actions/verify", () => ({
  sendVerification: vi.fn(),
  resendVerification: vi.fn(),
}));

describe("VerifyForm", () => {
  let mockSendVerification: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();

    const { sendVerification } = await import("@/lib/actions/verify");
    mockSendVerification = vi.mocked(sendVerification);
    mockSendVerification.mockResolvedValue({ redirect: "/success" });
  });

  afterEach(cleanup);

  describe("Input Focus", () => {
    test("should autofocus the code input on mount", () => {
      const { getByTestId } = render(<VerifyForm code="" isInvite={false} submit={false} />);
      expect(getByTestId("code-text-input")).toHaveFocus();
    });
  });

  describe("Auto-submit Behavior", () => {
    test("should call sendVerification automatically when submit=true", async () => {
      render(<VerifyForm userId="user-1" code="123456" isInvite submit={true} />);

      await waitFor(() => {
        expect(mockSendVerification).toHaveBeenCalledWith(
          expect.objectContaining({
            code: "123456",
            userId: "user-1",
          }),
        );
      });
    });

    test("should prefill code but not auto-submit when submit=false", () => {
      render(<VerifyForm userId="user-1" code="123456" isInvite submit={false} />);

      const input = screen.getByTestId("code-text-input");
      expect(input).toHaveValue("123456");

      const submitButton = screen.getByTestId("submit-button");
      expect(submitButton).toBeInTheDocument();

      expect(mockSendVerification).not.toHaveBeenCalled();
    });
  });

  test("sends no user ID when an email is verified", async () => {
    render(<VerifyForm loginName="me@example.com" organization="org-1" isInvite={false} submit={false} />);

    fireEvent.change(screen.getByTestId("code-text-input"), { target: { value: "123456" } });
    await waitFor(() => expect(screen.getByTestId("submit-button")).toBeEnabled());
    fireEvent.click(screen.getByTestId("submit-button"));

    await waitFor(() =>
      expect(mockSendVerification).toHaveBeenCalledWith({
        code: "123456",
        isInvite: false,
        loginName: "me@example.com",
        organization: "org-1",
        requestId: undefined,
      }),
    );
  });

  test("follows the way back to the sign-in when no new code can be sent", async () => {
    const { resendVerification } = await import("@/lib/actions/verify");
    vi.mocked(resendVerification).mockResolvedValue({ redirect: "/verify?organization=org-1" });
    render(<VerifyForm loginName="me@example.com" organization="org-1" isInvite={false} submit={false} />);

    fireEvent.click(screen.getByTestId("resend-button"));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/verify?organization=org-1"));
    expect(replace).not.toHaveBeenCalled();
  });
});
