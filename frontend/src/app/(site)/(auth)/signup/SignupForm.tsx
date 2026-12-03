"use client";

import { Suspense, useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signUp, type FormState } from "@/app/actions/auth";
import PasswordField from "@/components/auth/PasswordField";
import SubmitButton from "@/components/auth/SubmitButton";
import { AuthHeading, ContextBanner, Field, FormError, cardClass, linkClass } from "@/components/auth/ui";
import { registrationTitleForPath } from "@/lib/auth/roles";

interface SignupFormProps {
  withVerification: boolean;
  initialValues?: {
    firstName?: string;
    lastName?: string;
    email?: string;
    mobile?: string;
  };
}

function SignupFormInner({ initialValues }: SignupFormProps) {
  const params = useSearchParams();
  const redirectTo = params.get("redirect") || params.get("redirectTo") || "";
  const [state, action] = useActionState<FormState, FormData>(signUp, undefined);
  const errors = state?.fieldErrors ?? {};
  const query = redirectTo ? `?redirect=${encodeURIComponent(redirectTo)}` : "";
  const registering = registrationTitleForPath(redirectTo);

  return (
    <div className={cardClass}>
      <AuthHeading
        title="Create your account"
        subtitle="Just the basics. You will add the rest on the registration form."
      />

      {registering ? (
        <ContextBanner>
          You are registering as <strong>{registering}</strong>. Create your account and you will go straight back to the form.
        </ContextBanner>
      ) : null}

      <form action={action} className="space-y-4">
        <input type="hidden" name="redirect" value={redirectTo} />

        <div className="grid grid-cols-2 gap-4">
          <Field
            label="First name"
            name="firstName"
            autoComplete="given-name"
            placeholder="First name"
            maxLength={64}
            defaultValue={state?.values?.firstName ?? initialValues?.firstName}
            error={errors.firstName}
            autoFocus
          />
          <Field
            label="Last name"
            name="lastName"
            autoComplete="family-name"
            placeholder="Last name"
            maxLength={64}
            defaultValue={state?.values?.lastName ?? initialValues?.lastName}
            error={errors.lastName}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="Email address"
            defaultValue={state?.values?.email ?? initialValues?.email}
            error={errors.email}
          />
          <Field
            label="Mobile number"
            name="mobile"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Mobile number"
            defaultValue={state?.values?.mobile ?? initialValues?.mobile}
            error={errors.mobile}
          />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <PasswordField label="Password" name="password" autoComplete="new-password" placeholder="Create password" error={errors.password} />
          <PasswordField label="Confirm password" name="confirm" autoComplete="new-password" placeholder="Confirm password" error={errors.confirm} />
        </div>

        <FormError message={state?.error} />

        <SubmitButton label={registering ? "Create account and continue" : "Create account"} pendingLabel="Creating your account..." />

        <p className="text-center text-[12px] leading-4 text-[var(--rd-mute)]">
          By creating an account you agree to receive race updates by email and SMS.
        </p>
      </form>

      <div className="mt-4 border-t border-[var(--rd-line)] pt-4 text-center">
        <p className="text-[13px] text-[var(--rd-text)]">
          Already have an account?{" "}
          <Link href={`/login${query}`} className={linkClass}>
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function SignupForm({ withVerification, initialValues }: SignupFormProps) {
  return (
    <Suspense fallback={<div className="py-10 text-center text-xs text-neutral-400">Loading...</div>}>
      <SignupFormInner withVerification={withVerification} initialValues={initialValues} />
    </Suspense>
  );
}
