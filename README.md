# ZITADEL – asncy-Fork

> **English:** This is a private-purpose fork of [ZITADEL](https://github.com/zitadel/zitadel) used only by the asncy project. It is published to comply with the AGPL-3.0. No contributions are offered upstream and none are accepted here. The original upstream README follows below the line.

## Zweck
Dieser Fork dient ausschließlich dem Projekt asncy. Es gibt keine Upstream-Beiträge. Jeder Branch `asncy/<version>` liegt auf dem gleichnamigen Upstream-Release-Tag und trägt nur die unten gelisteten Commits. Kern- und Login-Image entstehen aus demselben Commit und tragen denselben Tag `<version>-asncy.<n>` (öffentlich in GHCR). Zu jedem Image-Tag gibt es den gleichnamigen Git-Tag; auf ihn zeigt der Link „Quellcode“ im Login-Footer.

## Änderungen (je Thema ein Commit-Präfix)
| Commit | Inhalt |
|---|---|
| `asncy: build` | Dieses README, `asncy/UPSTREAM` (Basis-Version und -Commit), `asncy/guard.sh` (Prüfungen vor dem Build), Workflow `.github/workflows/asncy-build.yml`; Upstream-Workflows und Dependabot entfernt; Lizenzdateien in beiden Images; Build-Argument `ASNCY_SOURCE_URL` im Login-Image |
| `asncy: names` | Registrierung ohne Vor-/Nachname. Alle User-Schreibaufrufe des Logins setzen den festen Platzhalter `-` (Vor-, Nach- und Anzeigename, Spitzname leer) und verwerfen Namen aus Formular, URL und externen IdPs |
| `asncy: person display` | Der Login zeigt nie einen Namen, sondern den Login-Namen; Avatar = erster Buchstabe des Login-Namens; Tab-Titel von `/signedin` ohne Namens-Platzhalter |
| `asncy: footer` | Footer auf jeder Login-Seite: Impressum (`customLink`), Datenschutz, Nutzungsbedingungen aus den Legal-Settings der Organisation (`{{.Lang}}` ersetzt) und Link „Quellcode“; Texte über die Schlüssel `asncy.footer.*` |
| `asncy: login languages` | `ko` und `vi` freigeschaltet; Sprachliste je Organisation aus dem Org-Metadatum `asncy.languages` (`{"languages":[…],"default":"…"}`), sonst aus `ASNCY_LANGUAGES` (Codes, die der Login nicht kennt, werden verworfen); alle `Accept-Language`-Einträge nach Präferenz; fehlende Texte je Schlüssel englisch |
| `asncy: idp` | Rückweg-URLs zum externen IdP (`successUrl`/`failureUrl`) und alle absoluten Login-URLs nutzen das Schema aus `X-Forwarded-Proto` statt `http` für jeden Host mit „localhost“. Abbruch beim Anbieter (`access_denied`, `user_cancelled_authorize`) führt von der Fehlerseite zurück zum Login (mit `organization`/`requestId`), auch nach automatischer Weiterleitung zum einzigen IdP der Org oder zum verknüpften IdP des Kontos und nach IdP-Start aus Registrierung oder IdP-Scope; beim Verknüpfen auf `/authenticator/set` zurück auf diese Seite. Andere IdP-Fehler, „Konto nicht gefunden“ und „Registrierung fehlgeschlagen“ zeigen einen Zurück-Link mit denselben Parametern |
| `asncy: idp policy` | Regeln für die Anmeldung über externe IdPs (`apps/login/src/lib/asncy/idp-policy.ts`). Nur mit `organization` und nur, wenn der IdP dort aktiv ist, auch für schon verknüpfte Konten; kein Rückfall auf die Standard-Organisation. Kontoanlage nur bei erlaubter Registrierung. Automatisch verknüpft wird nur mit Konten, deren E-Mail bestätigt ist oder die noch keine Anmeldemethode haben (Einladung, die E-Mail gilt danach als bestätigt), sonst Fehler `account_unverified` mit eigenem Text (`asncy.idp.accountUnverified`). Mit `EMAIL_VERIFICATION` entsteht ein Konto nur, wenn der IdP die E-Mail als bestätigt meldet, sonst Fehlerseite (`email_unverified`). Neue Konten bekommen die Sprache des Logins, eine Telefonnummer vom IdP wird verworfen. Fehlerseiten zeigen keine Fehlercodes mehr, „Verknüpfung fehlgeschlagen“ hat einen Zurück-Link. Mit „Unbekannte Benutzernamen ignorieren“ und erlaubter Passwort-Anmeldung führt die Eingabe der E-Mail auch bei verknüpften Konten zum Passwortschritt statt automatisch zum IdP (sonst wäre das Konto erkennbar und das Passwort nicht erreichbar); die Buttons der aktiven IdPs stehen deshalb auch auf der Passwortseite. Mit `EMAIL_VERIFICATION` nehmen Konten mit unbestätigter E-Mail keine Verknüpfung, keinen Passkey und keinen zweiten Faktor an, die Registrierung ohne Passwort beginnt mit der E-Mail-Bestätigung, und solche Konten landen auch mit Passkey beim Passwortschritt. Ein per Mail-Code begonnener Passkey lässt sich nur mit signiertem, browsergebundenem Nachweis abschließen. Konten mit eingetippter E-Mail legt nur ein IdP mit `isCreationAllowed` an. Nach einem Abbruch beim Anbieter zeigt die Seite, auf die es zurückgeht, einen Hinweis (`asncy.idp.cancelled`). Kern (`internal/api/idp/idp.go`): Die Fehler-Weiterleitung trägt nur feste Codes, ohne `error_description`; vom Anbieter werden nur `access_denied` und `user_cancelled_authorize` durchgereicht, alles andere heißt `idp_error`, Einzelheiten stehen im Log und im Intent. `/verify`, `/verify/success` und `/passkey/set` zeigen zu einer `userId` aus der URL keinen Anmeldenamen |
| `asncy: branding cache` | Cache der Branding-Settings je Public Host: die Asset-URLs (Logo, Schrift) tragen den Host der Anfrage, sonst lädt eine Community-Subdomain das Logo vom Host einer anderen (CSP `img-src 'self'` blockt es). Eigener LRU, damit beliebige Subdomains keine anderen Cache-Einträge verdrängen |
| `asncy: core languages` | Kern kennt `vi` (drei Sprachdateien mit englischem Basistext); keine Go-Änderung |
| `asncy: permissions` | Berechtigungsprüfung für `SetPassword` (v2, v2beta), `PasswordReset` (v2, v2beta) und `VerifyInviteCode` (v2): erlaubt nur für das eigene Konto oder mit `user.write` in der Organisation des Zielkontos (aus dem Event-Store, nicht aus dem Request). Ohne Berechtigung immer dieselbe Antwort `PermissionDenied`. Geprüft in den API-Handlern, damit Login V1 unverändert bleibt. Baustein `CheckPermissionUserCredentials` in `internal/command` mit Tests. E-Mail und Anmeldename ändern (`SetEmail`, `UpdateUser`, `UpdateHumanUser` in v2/v2beta, `SetMyEmail`, `UpdateMyUserName` in der Auth-API v1) verlangt immer `user.write` in der Organisation des Kontos, auch beim eigenen Konto. Dasselbe gilt für das Anlegen von Konten (`CreateUser`, `AddHumanUser`) mit jeder User-ID und für Metadaten in `UpdateUser`. Baustein `checkPermissionChangeLogin`; geprüft in den v2-Commands und in den v1-Handlern, damit Login V1 unverändert bleibt |
| `asncy: account manager role` | Zusätzliche Org-Rolle `ORG_ACCOUNT_MANAGER` in `cmd/defaults.yaml` mit `user.read`, `user.write`, `user.delete`: Konten einer Organisation verwalten, ohne Rollen zu vergeben (das können alle eingebauten Rollen mit `user.write`). `zitadel setup` überträgt sie in die Datenbank |
| `asncy: invite mail` | Einladungsmails nennen die Organisation des Kontos: `{{.ApplicationName}}` ist immer ihr Name (auch wenn der Aufrufer etwas anderes angibt), `{{.PrivacyLink}}` und `{{.ImprintLink}}` (`customLink`) kommen aus ihren Legal-Settings, `{{.Lang}}` darin wird ersetzt. Sind die Werte nicht lesbar, wird die Mail wiederholt. Betreffzeilen aller Mails enthalten keine HTML-Entitäten mehr (`A & B`). Betroffen: `internal/notification` (`handlers/asncy_invite.go`, `handlers/notification_worker.go`, `projections.go`, `types/user_email.go`) |
| `asncy: code mail` | Die Mails `VerifyEmail`, `PasswordReset` und `VerifyEmailOTP` zeigen den Code groß an der Stelle des Buttons und enthalten außer dem Footer keinen Link, unabhängig von Auslöser, `urlTemplate` und gespeicherter Mail-Vorlage. Ihre Vorlage `templates/asncy_code.html` steckt im Binary und gilt damit auch für bestehende Instanzen; ein Test vergleicht sie mit `static/templates/template.html`. Fehlt der Code, scheitert der Versand. Alle übrigen Mails nutzen weiter die gespeicherte Vorlage. Betroffen: `internal/notification` (`templates/`, `types/asncy_code.go`, `types/notification.go`) |
| `asncy: verification` | `/verify` und die zugehörigen Server-Funktionen nehmen einen Bestätigungscode nur mit eigener Session des Kontos an (`apps/login/src/lib/asncy/own-session.ts`): geprüfte Anmeldemethode oder Registrierung ohne Passwort in diesem Browser (signiertes Cookie `registration`, 24 Stunden, nur solange das Konto keine Anmeldemethode hat). Die User-ID kommt aus der Session. Ohne eigene Session erscheint ein für alle Konten gleicher Hinweis mit Weg zur Anmeldung. `/password/set` ignoriert `userId` und `code` aus der Adresse. Bestätigungs-, Reset- und Anmeldecode-Mails fordert der Login ohne `urlTemplate` an. Einladungen (`invite=true`) bleiben unverändert. Texte: `asncy.verify.signInRequired`, `asncy.password.restartReset`, `asncy.signIn` |
| `asncy: account privacy` | Der Login legt beim Einrichten eines Passkeys per Mail-Code die Session erst an, wenn der Kern den Code angenommen hat; abgelehnte Codes ergeben für jede User-ID dieselbe Meldung, ebenso jeder Code eines Kontos, das nicht aktiv ist. Scheitert die Session danach, geht die Einrichtung ohne sie weiter. Hat die Adresse bei der Registrierung (auch über externe IdPs) schon ein Konto, geht es weiter wie bei der Anmeldung mit dieser Adresse (`apps/login/src/lib/asncy/existing-account.ts`), ohne das eingegebene Passwort und ohne Verknüpfung. Erkannt wird das am Code `AlreadyExists` samt Fehlertext des Kerns; nach einem Update beide prüfen. Der Abschluss einer Anmeldung schreibt keinen Anmeldenamen ins Log (`actions/flow.ts`, `actions/password.ts`, `server/next-url.ts`) |
| `asncy: mail` | (1) SMTP-Anbieter aus der Laufzeit-Konfiguration (`ZITADEL_NOTIFICATIONS_SMTP_*`): Ist `Host` gesetzt, ersetzt er den Anbieter der Instanz; Zugangsdaten nur mit TLS, ungültige Werte brechen den Start ab. (2) Absender je Organisation des Empfängerkontos aus dem Org-Metadatum `asncy.sender` (`{"address":"noreply@…","name":"…"}`), ohne oder mit ungültigem Wert gilt der Absender des Anbieters. (3) Scheitert die Verbindung oder Anmeldung am SMTP-Server, wird die Mail wiederholt statt verworfen. (4) Vor jedem Versuch wird geprüft, ob der Code noch gilt; überholte, eingelöste oder abgelaufene Codes werden nicht mehr verschickt. (5) Eine SMTP-Sitzung dauert höchstens 30 Sekunden, damit ein stummer Server die Worker nicht blockiert, und ein Fehler nach der Annahme löst keine zweite Mail aus. Auf die Antwort zu `QUIT` wartet der Kern höchstens 2 Sekunden, das „versendet“-Ereignis wird auch nach Ablauf der Auftragsfrist geschrieben. Betroffen: `internal/notification` (`asncy_sender.go`, `channels.go`, `projections.go`, `channels/smtp/asncy_provider.go`, `channels/smtp/asncy_deadline.go`, `channels/smtp/channel.go`, `handlers/asncy_code.go`, `handlers/notification_worker.go`, `senders/email.go`, `types/notification.go`, `types/user_email.go`) und `cmd/defaults.yaml` |

## Lizenzen
Unverändert wie Upstream: Der Kern steht unter AGPL-3.0 (`LICENSE`, `LICENSING.md`), `apps/login` unter MIT (`apps/login/LICENSE`). Beide Images enthalten die jeweilige Lizenzdatei.

## Update auf ein neues Zitadel-Release
1. `git fetch upstream --tags` und `git switch -c asncy/<neu> <neues Tag>`.
2. Die Commits des bisherigen Branches übertragen: `git cherry-pick <Tag-des-alten-Release>..asncy/<alt>`. Konflikte je Commit lösen. Nachträge zu einem Thema (gleiches Präfix) dabei per `git rebase -i` in dessen Commit einfalten, damit je Thema ein Commit bleibt. Neue Upstream-Workflows löschen. Bringt Upstream selbst `vi` mit, den Commit `asncy: core languages` verwerfen.
   Prüft Upstream bei diesen Aufrufen selbst die Berechtigung, den Commit `asncy: permissions` verwerfen und nur seine Tests behalten. Schlagen sie gegen die Upstream-Lösung fehl, bleibt nur der fehlende Rest als Commit. In asncy-auth danach `make test-authz` ausführen.
3. `asncy/UPSTREAM` auf Version und Commit des neuen Tags setzen und `asncy/guard.sh` ausführen.
4. Diff-Review aller asncy-Commits gegen das neue Tag (Passwortpfad: keine neue Verarbeitung, keine Logs von Formularwerten).
5. In asncy-auth lokal bauen und testen (`make fork-build REF=asncy/<neu>`).
6. Branch pushen und den Workflow „asncy build“ auf dem neuen Branch mit Revision `1` starten.
7. asncy-auth zuerst auf Staging, danach auf Produktion umstellen. Erst dann den Standard-Branch dieses Repos auf den neuen Branch setzen. Alte Branches und Tags bleiben bestehen.

Sicherheitsreleases werden zeitnah nachgezogen. Ein Rückfall auf die Upstream-Images ist keine Option.

---

<p align="center">
    <img src="./apps/docs/public/img/logos/zitadel-logo-dark@2x.png#gh-light-mode-only" alt="ZITADEL Logo" max-height="200px" width="auto" />
    <img src="./apps/docs/public/img/logos/zitadel-logo-light@2x.png#gh-dark-mode-only" alt="ZITADEL Logo" max-height="200px" width="auto" />
</p>

<p align="center">
    <a href="https://vscode.dev/redirect?url=vscode://ms-vscode-remote.remote-containers/cloneInVolume?url=https://github.com/zitadel/zitadel" alt="Open in Dev Container">
        <img src="https://img.shields.io/static/v1?label=Dev%20Containers&message=Open&color=blue" /></a>
    <a href="https://github.com/zitadel/zitadel/blob/main/LICENSE" alt="License">
        <img src="https://badgen.net/github/license/zitadel/zitadel/" /></a>
    <a href="https://bestpractices.coreinfrastructure.org/projects/6662">
        <img src="https://bestpractices.coreinfrastructure.org/projects/6662/badge"></a>
    <a href="https://github.com/semantic-release/semantic-release" alt="semantic-release">
        <img src="https://img.shields.io/badge/%20%20%F0%9F%93%A6%F0%9F%9A%80-semantic--release-e10079.svg" /></a>
    <a href="https://github.com/zitadel/zitadel/actions" alt="ZITADEL Release">
        <img alt="GitHub Workflow Status (with event)" src="https://img.shields.io/github/actions/workflow/status/zitadel/zitadel/build.yml?event=pull_request"></a>
    <a href="https://zitadel.com/docs/support/software-release-cycles-support" alt="Release">
        <img src="https://badgen.net/github/release/zitadel/zitadel/stable" /></a>
    <a href="https://goreportcard.com/report/github.com/zitadel/zitadel" alt="Go Report Card">
        <img src="https://goreportcard.com/badge/github.com/zitadel/zitadel" /></a>
    <a href="https://codecov.io/gh/zitadel/zitadel" alt="Code Coverage">
        <img src="https://codecov.io/gh/zitadel/zitadel/branch/main/graph/badge.svg" /></a>
    <a href="https://github.com/zitadel/zitadel/graphs/contributors" alt="Contributors">
        <img alt="GitHub contributors" src="https://img.shields.io/github/contributors/zitadel/zitadel"></a>
    <a href="https://discord.gg/YgjEuJzZ3x" alt="Discord Chat">
        <img src="https://badgen.net/discord/online-members/YgjEuJzZ3x" /></a>
</p>

<p align="center">
    <a href="https://openid.net/certification/#OPs" alt="OpenID Connect Certified">
        <img src="./apps/docs/public/img/logos/oidc-cert.png" /></a>
</p>

## The Identity Infrastructure for Developers

**ZITADEL** is an open-source identity and access management platform built for teams that need more than basic auth. Whether you're securing a SaaS product, building a B2B platform, or self-hosting a production IAM stack — ZITADEL gives you everything out of the box: SSO, MFA, Passkeys, OIDC, SAML, SCIM, and a battle-tested multi-tenancy model.

No vendor lock-in. No compromise on control. Just a robust, API-first identity platform you can own.

---

**[🏡 Website](https://zitadel.com) &nbsp;|&nbsp; [💬 Chat](https://zitadel.com/chat) &nbsp;|&nbsp; [📋 Docs](https://zitadel.com/docs/) &nbsp;|&nbsp; [🧑‍💻 Blog](https://zitadel.com/blog) &nbsp;|&nbsp; [📞 Contact](https://zitadel.com/contact/)**

---

## Why ZITADEL

We built ZITADEL to handle the hardest IAM challenges at scale — starting with multi-tenancy.

| | ZITADEL | FusionAuth | Keycloak | Auth0/Okta |
|---|---|---|---|---|
| Open-source | ✅ | ❌ | ✅ | ❌ |
| Self-hostable | ✅ | ✅ | ✅ | ❌ |
| Infrastructure-level tenants | ✅ Instances (High scale) | ✅ Tenants | 🟡 Realms (Scaling limits) | ❌ (Multi-tenant = multi-account) |
| B2B Organizations | ✅ Native & Unlimited | 🟡 via Entity Management | ✅ (Recent addition) | 🟡 (Plan/Account dependent) |
| Full audit trail | ✅ Comprehensive Event Stream* | 🟡 Audit logs | 🟡 Audit logs | 🟡 Audit logs |
| Passkeys (FIDO2) | ✅ | ✅ | ✅ | ✅ |
| [Actions / webhooks](https://zitadel.com/docs/concepts/features/actions_v2) | ✅ | ✅ | 🟡 via SPI | ✅ |
| API-first (gRPC + REST) | ✅ | 🟡 REST only | 🟡 REST only | 🟡 REST only |
| SaaS + self-host parity | ✅ | ✅ | ➖ N/A | ➖ N/A |

ZITADEL Cloud and self-hosted ZITADEL run the same codebase.

**Key differentiators for architects:**
- **Relational core, event-driven soul** — every mutation is written as an immutable event for a complete, API-accessible [audit trail](https://zitadel.com/docs/concepts/features/audit-trail). Unlike systems that log only select activities, ZITADEL provides a comprehensive event stream that can be audited or streamed to external systems via Webhooks.
- **Strict multi-tenant hierarchy** — Identity System → Organizations → Projects, with isolated data and policy scoping at multiple levels
- **API-first design** — every resource and action is available via [connectRPC, gRPC, and HTTP/JSON APIs](https://zitadel.com/docs/apis/introduction)
- **[Zero-downtime updates](https://zitadel.com/docs/concepts/architecture/solution#zero-downtime-updates)** and [horizontal scalability](https://zitadel.com/docs/self-hosting/manage/updating_scaling) without external session stores

---

## Get Started in 3 Minutes

👉 [Quick Start Guide](https://zitadel.com/docs/guides/start/quickstart)

### ZITADEL Self-Hosted

```bash
# Docker Compose — up and running in under 3 minutes
curl -LO https://raw.githubusercontent.com/zitadel/zitadel/main/deploy/compose/docker-compose.yml \
  && curl -LO https://raw.githubusercontent.com/zitadel/zitadel/main/deploy/compose/.env.example \
  && cp .env.example .env \
  && docker compose up -d --wait
```

Full deployment guides:
- [Docker Compose](https://zitadel.com/docs/self-hosting/deploy/compose) 
- [Kubernetes](https://zitadel.com/docs/self-hosting/deploy/kubernetes)

> Need professional support for your self-hosted deployment? [Contact us](https://zitadel.com/contact).

### ZITADEL Cloud (SaaS)

Start for free at [zitadel.com](https://zitadel.com) — no credit card required. Available in US · EU · AU · CH. [Pay-as-you-go pricing](https://zitadel.com/pricing).

---

## Integrate with the V2 API

ZITADEL exposes every capability over a typed API. Here's how to create a user with the V2 REST API:

```bash
curl -X POST https://$ZITADEL_DOMAIN/v2/users/human \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "username": "alice@example.com",
    "profile": { "givenName": "Alice", "familyName": "Smith" },
    "email": { "email": "alice@example.com", "sendCode": {} }
  }'
```

Explore the full [API reference](https://zitadel.com/docs/apis/introduction) — including connectRPC and gRPC transports — or jump straight to [quickstart examples](https://zitadel.com/docs/guides/start/quickstart).

---

## Features

**Authentication**
- Single Sign On (SSO) · Username/Password · [Passkeys (FIDO2 / WebAuthn)](https://zitadel.com/docs/concepts/features/passkeys)
- MFA: OTP, U2F, OTP Email, OTP SMS
- [LDAP](https://zitadel.com/docs/guides/integrate/identity-providers/ldap) · [Enterprise IdPs and social logins](https://zitadel.com/docs/guides/integrate/identity-providers/introduction)
- [OpenID Connect certified](https://openid.net/certification/#OPs) · [SAML 2.0](https://zitadel.com/docs/apis/saml/endpoints) · [Device authorization](https://zitadel.com/docs/guides/integrate/login/oidc/device-authorization)
- [Machine-to-machine](https://zitadel.com/docs/guides/integrate/service-accounts/authenticate-service-accounts): JWT Profile, PAT, Client Credentials
- [Token exchange and impersonation](https://zitadel.com/docs/guides/integrate/token-exchange)
- [Custom sessions](https://zitadel.com/docs/guides/integrate/login-ui/username-password) for flows beyond OIDC/SAML
- [Hosted Login V2](https://zitadel.com/docs/guides/integrate/login/hosted-login)

**Multi-Tenancy**
- [Identity brokering](https://zitadel.com/docs/concepts/features/identity-brokering) with pre-built IdP templates
- [Customizable B2B onboarding](https://zitadel.com/docs/guides/integrate/onboarding/b2b) with self-service for customers
- [Delegated role management](https://zitadel.com/docs/guides/manage/console/projects-overview) to third parties
- [Domain discovery](https://zitadel.com/docs/guides/solution-scenarios/domain-discovery)

**Integration**
- [gRPC, connectRPC, and REST APIs](https://zitadel.com/docs/apis/introduction) for every resource
- [Actions](https://zitadel.com/docs/concepts/features/actions_v2): webhooks, custom code, token enrichment
- [RBAC](https://zitadel.com/docs/guides/integrate/retrieve-user-roles) · [SCIM 2.0 Server](https://zitadel.com/docs/apis/scim2)
- [Audit log and SOC/SIEM integration](https://zitadel.com/docs/guides/integrate/external-audit-log)
- [SDKs and example apps](https://zitadel.com/docs/sdk-examples/introduction)

**Self-Service & Admin**
- [Self-registration](https://zitadel.com/docs/concepts/features/selfservice#registration) with email/phone verification
- [Administration Console](https://zitadel.com/docs/guides/manage/console/console-overview) for orgs and projects
- [Custom branding](https://zitadel.com/docs/guides/manage/customize/branding) per organization

**Deployment**
- [PostgreSQL](https://zitadel.com/docs/self-hosting/manage/database#postgres) (≥ 14) · [Zero-downtime updates](https://zitadel.com/docs/concepts/architecture/solution#zero-downtime-updates) · [High scalability](https://zitadel.com/docs/self-hosting/manage/production)

Track upcoming features on our [roadmap](https://zitadel.com/roadmap) and follow our [changelog](https://zitadel.com/changelog) for recent updates.

---

## Showcase

### Login V2

Our new, fully customizable login experience — [documentation](https://zitadel.com/docs/guides/integrate/login/hosted-login)

---

## Adopters & Ecosystem

Used in production by organizations worldwide. See the full [Adopters list](./ADOPTERS.md) — and add yours by submitting a pull request.

- **SDKs**: [All supported languages and frameworks](https://zitadel.com/docs/sdk-examples/introduction)
- **Examples**: [Clone and use our examples](https://zitadel.com/docs/sdk-examples/introduction)

---

## How To Contribute

ZITADEL is built in the open and welcoming to contributions of all kinds.

- 📖 Read the [Contribution Guide](./CONTRIBUTING.md) to get started
- 💬 Join the conversation on [Discord](https://zitadel.com/chat)
- 🐛 Report bugs or request features via [GitHub Issues](https://github.com/zitadel/zitadel/issues)

## Contributors

<a href="https://github.com/zitadel/zitadel/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=zitadel/zitadel" />
</a>

Made with [contrib.rocks](https://contrib.rocks/preview?repo=zitadel/zitadel).

---

## Security

Security policy: [SECURITY.md](./SECURITY.md)

[Vulnerability Disclosure Policy](https://zitadel.com/legal/vulnerability-disclosure-policy) — how to responsibly report security issues.

[Technical Advisories](https://zitadel.com/docs/support/technical_advisory) are published for major issues that could impact security or stability in production.

## License

[AGPL-3.0](./LICENSE) — see [LICENSING.md](./LICENSING.md) for the full licensing policy, including Apache 2.0 and MIT exceptions for specific directories.
