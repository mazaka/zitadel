import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { SignInNotice } from "./sign-in-notice";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

describe("SignInNotice", () => {
  afterEach(cleanup);

  test("leads to the sign-in of the same community and keeps the request", () => {
    render(<SignInNotice message="verify" organization="org-1" requestId="oidc_1" />);

    expect(screen.getByText("verify.signInRequired")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/loginname?organization=org-1&requestId=oidc_1");
  });

  test("names the way back for a password reset", () => {
    render(<SignInNotice message="passwordReset" />);

    expect(screen.getByText("password.restartReset")).toBeInTheDocument();
  });
});
