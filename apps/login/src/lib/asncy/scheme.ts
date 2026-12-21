// Schema der öffentlichen URL einer Anfrage. Reine Funktion ohne Server-Abhängigkeit, damit sie
// testbar bleibt; die Header liest der Aufrufer.

/**
 * `X-Forwarded-Proto` des Reverse Proxy, sonst `http` nur für lokale Entwicklung ohne Proxy.
 * Wird für absolute Rückweg-URLs gebraucht (IdP-Callback), die Zitadel an den Browser schickt.
 */
export function publicScheme(forwardedProto: string | null | undefined, host: string): "http" | "https" {
  const proto = (forwardedProto ?? "").split(",")[0]?.trim().toLowerCase();
  if (proto === "https" || proto === "http") {
    return proto;
  }
  const hostname = host.trim().toLowerCase().replace(/:\d+$/, "");
  return hostname === "localhost" || hostname.endsWith(".localhost") ? "http" : "https";
}
