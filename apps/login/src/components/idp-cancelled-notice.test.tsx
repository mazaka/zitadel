import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { IdpCancelledNotice } from "./idp-cancelled-notice";

vi.mock("./translated", () => ({
  Translated: ({ i18nKey, namespace }: { i18nKey: string; namespace: string }) => `${namespace}.${i18nKey}`,
}));

describe("IdpCancelledNotice", () => {
  afterEach(cleanup);

  test("tells that the sign-in was cancelled at the provider", () => {
    expect(render(<IdpCancelledNotice notice="idp_cancelled" />).container).toHaveTextContent("asncy.idp.cancelled");
  });

  test.each([undefined, "", "Call 555 to unlock"])("shows nothing for %o", (notice) => {
    expect(render(<IdpCancelledNotice notice={notice} />).container).toBeEmptyDOMElement();
  });
});
