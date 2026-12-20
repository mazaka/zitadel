import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { RegisterFormIDPIncomplete } from "./register-form-idp-incomplete";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/lib/actions/register", () => ({
  registerUserAndLinkToIDP: vi.fn(),
}));

vi.mock("@/lib/actions/flow", () => ({
  handleServerActionResponse: vi.fn(),
}));

const defaultProps = {
  organization: "org-1",
  idpIntent: { idpIntentId: "intent-1", idpIntentToken: "token-1" },
};

describe("RegisterFormIDPIncomplete", () => {
  afterEach(cleanup);

  test("should autofocus the username input when idpUserName is not provided", () => {
    const { getByTestId } = render(<RegisterFormIDPIncomplete {...defaultProps} />);
    expect(getByTestId("username-text-input")).toHaveFocus();
  });

  test("should autofocus the email input when idpUserName is provided", () => {
    const { getByTestId } = render(<RegisterFormIDPIncomplete {...defaultProps} idpUserName="existing-user" />);
    expect(getByTestId("email-text-input")).toHaveFocus();
  });

  test("should not render name fields", () => {
    const { queryByTestId } = render(<RegisterFormIDPIncomplete {...defaultProps} idpUserName="existing-user" />);
    expect(queryByTestId("firstname-text-input")).toBeNull();
    expect(queryByTestId("lastname-text-input")).toBeNull();
  });
});
