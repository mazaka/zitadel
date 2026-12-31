import Link from "next/link";
import { Alert, AlertType } from "./alert";
import { Button } from "./button";
import { Translated } from "./translated";

const MESSAGE_KEYS = {
  verify: "verify.signInRequired",
  passwordReset: "password.restartReset",
};

type Props = {
  message: keyof typeof MESSAGE_KEYS;
  organization?: string;
  requestId?: string;
};

export function SignInNotice({ message, organization, requestId }: Props) {
  const params = new URLSearchParams();
  if (organization) {
    params.set("organization", organization);
  }
  if (requestId) {
    params.set("requestId", requestId);
  }

  return (
    <div className="w-full py-4" data-testid="sign-in-notice">
      <Alert type={AlertType.INFO}>
        <Translated i18nKey={MESSAGE_KEYS[message]} namespace="asncy" />
      </Alert>
      <Link href={`/loginname?${params}`}>
        <Button className="mt-4 w-full justify-center" data-testid="sign-in-button">
          <Translated i18nKey="signIn" namespace="asncy" />
        </Button>
      </Link>
    </div>
  );
}
