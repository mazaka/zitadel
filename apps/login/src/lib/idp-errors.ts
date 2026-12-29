/** The account with this email exists, but nobody has confirmed that address yet. */
export const ACCOUNT_UNVERIFIED_ERROR = "account_unverified";

/** `notice` of the login page after a cancel at the provider. */
export const IDP_CANCELLED_NOTICE = "idp_cancelled";

// OAuth `access_denied` (Google, generic OIDC) and Apple's `user_cancelled_authorize`: the person cancelled at the provider
const PROVIDER_CANCEL_ERRORS = new Set(["access_denied", "user_cancelled_authorize"]);

export function isProviderCancel(code: string | undefined): boolean {
  return !!code && PROVIDER_CANCEL_ERRORS.has(code);
}
