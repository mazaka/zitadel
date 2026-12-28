import "server-only";

import { getActiveIdentityProviders, getLoginSettings, ServiceConfig } from "@/lib/server/zitadel";

export type IdpAccess =
  { allowed: true; allowRegister: boolean } | { allowed: false; error: "no_organization_context" | "validation_failed" };

/**
 * Entscheidet anhand der Zitadel-Einstellungen, ob ein IdP in dieser Organisation gilt.
 * `organization` steht unsigniert in der Rückweg-URL: Ohne diese Prüfung entstünden Konten in
 * Organisationen ohne diesen IdP oder, bei fehlendem Wert, in der Standard-Organisation.
 */
export async function checkIdpAccess({
  serviceConfig,
  organization,
  idpId,
}: {
  serviceConfig: ServiceConfig;
  organization?: string;
  idpId: string;
}): Promise<IdpAccess> {
  if (!organization) {
    return { allowed: false, error: "no_organization_context" };
  }

  const loginSettings = await getLoginSettings({ serviceConfig, organization });
  if (!loginSettings?.allowExternalIdp) {
    return { allowed: false, error: "validation_failed" };
  }

  const active = await getActiveIdentityProviders({ serviceConfig, orgId: organization });
  if (!active.identityProviders?.some((idp) => idp.id === idpId)) {
    return { allowed: false, error: "validation_failed" };
  }

  return { allowed: true, allowRegister: !!loginSettings.allowRegister };
}

export type LinkDecision = "link" | "link_and_verify" | "refuse_unverified";

/**
 * Ein unbestätigtes Konto mit Anmeldemethode kann jemand mit fremder E-Mail vorab angelegt haben;
 * nach dem Verknüpfen käme er mit seinem Passwort weiter hinein. Ohne Anmeldemethode ist es eine Einladung.
 */
export function decideAutoLink({
  emailVerified,
  hasAuthMethods,
}: {
  emailVerified: boolean;
  hasAuthMethods: boolean;
}): LinkDecision {
  if (emailVerified) return "link";
  return hasAuthMethods ? "refuse_unverified" : "link_and_verify";
}
