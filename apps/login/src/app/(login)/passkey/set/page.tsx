import { Alert, AlertType } from "@/components/alert";
import { DynamicTheme } from "@/components/dynamic-theme";
import { RegisterPasskey } from "@/components/register-passkey";
import { RestartSignIn } from "@/components/restart-sign-in";
import { textLinkClasses } from "@/components/text-button";
import { Translated } from "@/components/translated";
import { UserAvatar } from "@/components/user-avatar";
import { getSetupAuthorizationError, setupErrorTranslationKey } from "@/lib/server/enrollment-guard";
import { getServiceConfig } from "@/lib/server/service-url";
import { loadMostRecentSession } from "@/lib/server/session";
import { getBrandingSettings } from "@/lib/server/zitadel";
import { Session } from "@zitadel/proto/zitadel/session/v2/session_pb";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("passkey");
  return { title: t("set.title") };
}

export default async function Page(props: { searchParams: Promise<Record<string | number | symbol, string | undefined>> }) {
  const searchParams = await props.searchParams;

  const { userId, loginName, prompt, organization, requestId, code, codeId } = searchParams;

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  // also allow no session to be found for userId-based flows
  let session: Session | undefined;
  if (loginName) {
    session = await loadMostRecentSession({
      serviceConfig,
      sessionParams: {
        loginName,
        organization,
      },
    });
  }

  const branding = await getBrandingSettings({ serviceConfig, organization });

  // Defense in depth alongside registerPasskeyLink: don't offer the registration form for a
  // session that may not set up a passkey (unauthorized session or passkeys not allowed).
  // In the emailed code flow (userId + code) the code itself authorizes the registration, and
  // RegisterPasskey uses it even if a session is in the browser; otherwise registerPasskeyLink
  // applies the same check.
  const isCodeFlow = !!(userId && code && codeId);
  let setupError: string | null = null;
  if (session?.factors?.user?.id && !isCodeFlow) {
    setupError = await getSetupAuthorizationError({
      serviceConfig,
      session,
      userId: session.factors.user.id,
      method: "passkey",
    });
  }

  // In the code flow the passkey is registered for the code's user, not for the session. The code is
  // only checked on Continue, so that user's name must not be shown (anyone could look up emails).
  const shownLoginName = isCodeFlow ? undefined : (loginName ?? session?.factors?.user?.loginName);

  return (
    <DynamicTheme branding={branding}>
      <div className="flex flex-col space-y-4">
        <h1>
          <Translated i18nKey="set.title" namespace="passkey" />
        </h1>

        <p className="ztdl-p mb-6 block">
          <Translated i18nKey="set.description" namespace="passkey" />
        </p>

        {session && !isCodeFlow && (
          <UserAvatar
            loginName={shownLoginName}
            displayName={session.factors?.user?.displayName}
            showDropdown
            searchParams={searchParams}
          ></UserAvatar>
        )}
      </div>

      <div className="w-full">
        <Alert type={AlertType.INFO}>
          <span>
            <Translated i18nKey="set.info.description" namespace="passkey" />
            <a
              className={textLinkClasses}
              target="_blank"
              href="https://zitadel.com/docs/guides/manage/user/reg-create-user#with-passwordless"
            >
              <Translated i18nKey="set.info.link" namespace="passkey" />
            </a>
          </span>
        </Alert>

        {!session && !isCodeFlow && (
          <div className="py-4">
            <Alert>
              {/* context was provided but the session could not be resolved (cookie missing, invalid or expired) */}
              <Translated i18nKey={loginName || userId ? "sessionExpired" : "unknownContext"} namespace="error" />
            </Alert>
            <RestartSignIn loginName={loginName} organization={organization} requestId={requestId} />
          </div>
        )}

        {setupError && (
          <div className="py-4">
            <Alert>
              <Translated i18nKey={setupErrorTranslationKey(setupError)} namespace="error" />
            </Alert>
          </div>
        )}

        {!setupError && (session?.id || isCodeFlow) && (
          <RegisterPasskey
            sessionId={session?.id}
            userId={userId}
            isPrompt={!!prompt}
            organization={organization}
            requestId={requestId}
            code={code}
            codeId={codeId}
            loginName={shownLoginName}
          />
        )}
      </div>
    </DynamicTheme>
  );
}
