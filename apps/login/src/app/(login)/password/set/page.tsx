import { Alert, AlertType } from "@/components/alert";
import { DynamicTheme } from "@/components/dynamic-theme";
import { SetPasswordForm } from "@/components/set-password-form";
import { SignInNotice } from "@/components/sign-in-notice";
import { Translated } from "@/components/translated";
import { UserAvatar } from "@/components/user-avatar";
import { resolveMailLinkRequestId } from "@/lib/server/mail-request-proof";
import { getServiceConfig } from "@/lib/server/service-url";
import { loadMostRecentSession } from "@/lib/server/session";
import { getBrandingSettings, getDefaultOrg, getLoginSettings, getPasswordComplexitySettings } from "@/lib/server/zitadel";
import { Organization } from "@zitadel/proto/zitadel/org/v2/org_pb";
import { Session } from "@zitadel/proto/zitadel/session/v2/session_pb";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("password");
  return { title: t("set.title") };
}

export default async function Page(props: { searchParams: Promise<Record<string | number | symbol, string | undefined>> }) {
  const rawSearchParams = await props.searchParams;

  // the request of a mail link is only kept in the browser that asked for that mail
  const requestId = await resolveMailLinkRequestId({
    code: rawSearchParams.code,
    requestId: rawSearchParams.requestId,
    mailId: rawSearchParams.mailId,
  });

  // A user ID or a code in the URL is ignored: the code is typed in where the reset was started.
  const { loginName, organization, initial } = rawSearchParams;
  const searchParams = { loginName, organization, initial, requestId };

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  let defaultOrganization;
  if (!organization) {
    const org: Organization | null = await getDefaultOrg({ serviceConfig });
    if (org) {
      defaultOrganization = org.id;
    }
  }

  // also allow no session to be found (ignoreUnkownUsername)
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

  const branding = await getBrandingSettings({ serviceConfig, organization: organization ?? defaultOrganization });

  const passwordComplexity = await getPasswordComplexitySettings({
    serviceConfig,
    organization: organization ?? session?.factors?.user?.organizationId ?? defaultOrganization,
  });

  const loginSettings = await getLoginSettings({
    serviceConfig,
    organization: organization ?? session?.factors?.user?.organizationId ?? defaultOrganization,
  });

  if (!loginSettings) {
    return (
      <DynamicTheme branding={branding}>
        <div className="mx-auto flex max-w-sm flex-col space-y-4 pt-4">
          <Alert>
            <Translated i18nKey="errors.couldNotGetLoginSettings" namespace="loginname" />
          </Alert>
        </div>
      </DynamicTheme>
    );
  }

  if (!loginName) {
    return (
      <DynamicTheme branding={branding}>
        <div className="flex flex-col space-y-4">
          <h1>
            <Translated i18nKey="set.title" namespace="password" />
          </h1>
        </div>
        <SignInNotice message="passwordReset" organization={organization} requestId={requestId} />
      </DynamicTheme>
    );
  }

  // The user is not looked up here: the page would have to hand the result to the browser.
  // changePassword resolves the user from the loginName on submit.
  return (
    <DynamicTheme branding={branding}>
      <div className="flex flex-col space-y-4">
        <h1>
          <Translated i18nKey="set.title" namespace="password" />
        </h1>
        <p className="ztdl-p mb-6 block">
          <Translated i18nKey="set.description" namespace="password" />
        </p>

        {/* A missing session is expected here: the reset works via code and loginName, and under
            enumeration protection no session exists by design. */}
        {session ? (
          <UserAvatar
            loginName={loginName}
            displayName={session.factors?.user?.displayName}
            showDropdown
            searchParams={searchParams}
          ></UserAvatar>
        ) : (
          <UserAvatar loginName={loginName} displayName={loginName} showDropdown searchParams={searchParams}></UserAvatar>
        )}
      </div>

      <div className="w-full">
        {!initial && (
          <Alert type={AlertType.INFO}>
            <Translated i18nKey="set.codeSent" namespace="password" />
          </Alert>
        )}

        {passwordComplexity ? (
          <SetPasswordForm
            userId={session?.factors?.user?.id}
            loginName={loginName}
            requestId={requestId}
            organization={organization}
            defaultOrganization={defaultOrganization}
            passwordComplexitySettings={passwordComplexity}
            codeRequired={!(initial === "true")}
          />
        ) : (
          <div className="py-4">
            <Alert>
              <Translated i18nKey="failedLoading" namespace="error" />
            </Alert>
          </div>
        )}
      </div>
    </DynamicTheme>
  );
}
