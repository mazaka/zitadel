"use client";

import { registerUserAndLinkToIDP } from "@/lib/actions/register";
import { handleServerActionResponse } from "@/lib/client-utils";
import { useSettledAction } from "@/lib/settled-action";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FieldValues, useForm } from "react-hook-form";
import { Alert } from "./alert";
import { BackButton } from "./back-button";
import { Button, ButtonVariants } from "./button";
import { TextInput } from "./input";
import { Spinner } from "./spinner";
import { Translated } from "./translated";

type Inputs =
  | {
      email: string;
      username?: string;
    }
  | FieldValues;

type Props = {
  organization: string;
  requestId?: string;
  idpIntent: {
    idpIntentId: string;
    idpIntentToken: string;
  };
  defaultValues?: {
    email?: string;
  };
  idpUserName?: string;
  flowFingerprint?: string;
};

export function RegisterFormIDPIncomplete({
  organization,
  requestId,
  idpIntent,
  defaultValues,
  idpUserName,
  flowFingerprint,
}: Props) {
  const { register, handleSubmit, formState } = useForm<Inputs>({
    mode: "onChange",
    defaultValues: {
      email: defaultValues?.email ?? "",
    },
  });

  const t = useTranslations("register");
  const router = useRouter();
  const runAction = useSettledAction();

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  async function submitAndRegister(values: Inputs) {
    setLoading(true);
    try {
      const response = await runAction(() =>
        registerUserAndLinkToIDP({
          idpUserName: idpUserName ? idpUserName : values.username,
          email: values.email,
          organization: organization,
          requestId: requestId,
          idpIntent: idpIntent,
          flowFingerprint: flowFingerprint,
        }),
      );

      handleServerActionResponse(response, router, setError);
    } catch {
      setError("Could not register user");
    } finally {
      setLoading(false);
    }
  }

  const { errors } = formState;

  return (
    <>
      <form className="w-full">
        <div className="mb-4 grid grid-cols-1 gap-4">
          {!idpUserName && (
            <div className="">
              <TextInput
                type="text"
                autoComplete="username"
                autoFocus
                required
                {...register("username", { required: "Username is required" })}
                label="Username"
                error={errors.username?.message as string}
                data-testid="username-text-input"
              />
            </div>
          )}
          <div className="">
            <TextInput
              type="email"
              autoComplete="email"
              autoFocus={!!idpUserName}
              required
              {...register("email", { required: t("required.email") })}
              label={t("labels.email")}
              error={errors.email?.message as string}
              data-testid="email-text-input"
            />
          </div>
        </div>

        {error && (
          <div className="py-4">
            <Alert>{error}</Alert>
          </div>
        )}

        <div className="mt-8 flex w-full flex-row items-center justify-between">
          <BackButton data-testid="back-button" />
          <Button
            type="submit"
            variant={ButtonVariants.Primary}
            disabled={loading || !formState.isValid}
            onClick={handleSubmit(submitAndRegister)}
            data-testid="submit-button"
          >
            {loading && <Spinner className="mr-2 h-5 w-5" />} <Translated i18nKey="submit" namespace="register" />
          </Button>
        </div>
      </form>
    </>
  );
}
