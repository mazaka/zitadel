// only these codes are shown on the failure and linking-failed pages, anything else in the URL is ignored
const KNOWN_IDP_ERRORS = new Set([
  "flow_mismatch",
  "no_organization_context",
  "missing_idp_user_info",
  "user_creation_failed",
  "missing_idp_info",
  "session_invalid",
  "session_mismatch",
  "linking_not_allowed",
  "user_not_found",
  "validation_failed",
  "missing_organization",
  "external_idp_taken",
]);

export function isKnownIdpError(code: string | undefined): code is string {
  return !!code && KNOWN_IDP_ERRORS.has(code);
}

// OAuth `access_denied` (Google, generic OIDC) and Apple's `user_cancelled_authorize`: the person cancelled at the provider
const PROVIDER_CANCEL_ERRORS = new Set(["access_denied", "user_cancelled_authorize"]);

export function isProviderCancel(code: string | undefined): boolean {
  return !!code && PROVIDER_CANCEL_ERRORS.has(code);
}
