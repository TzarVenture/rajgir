import Link from "next/link";
import { LuArrowLeft } from "react-icons/lu";
import AuthShell from "@/components/auth/AuthShell";
import { RoleChooser } from "@/components/auth/RoleChooser";
import { cancelPendingRegistration } from "@/app/actions/auth";
import { ACCOUNT_TYPES } from "@/lib/auth/roles";
import { getCurrentUser, getPendingRegistration } from "@/lib/auth/session";

export const metadata = {
  title: "Register | Rajgir Marathon 2027",
  description: "Choose how you want to take part in the Rajgir Marathon 2027.",
};

/**
 * "What do you want to register as?" Every card is a plain link to that registration page, which handles
 * sign-in/sign-up itself. Nothing is saved here.
 */
export default async function RegisterChooserPage() {
  const [user, pending] = await Promise.all([getCurrentUser(), getPendingRegistration()]);

  const isAuthenticated = Boolean(user && !user.isPending);

  return (
    <AuthShell width="full">
      {pending ? (
        <div className="mx-auto mb-5 flex w-fit max-w-full items-center gap-1 rounded-full border border-[#E8E8EC] bg-white p-1 pr-1.5 text-[13px] shadow-[0_1px_2px_rgba(22,22,26,.04)]">
          <Link
            href="/signup"
            aria-label="Back to account details"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#4A4A55] transition-colors hover:bg-[#F7F7F8] hover:text-[#16161A]"
          >
            <LuArrowLeft className="h-4 w-4" aria-hidden />
          </Link>
          <span className="flex min-w-0 items-center gap-2 px-1">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#16161A] text-[11px] font-semibold uppercase text-white" aria-hidden>
              {pending.email.charAt(0)}
            </span>
            <span className="truncate font-medium text-[#16161A]">{pending.email}</span>
          </span>
          <span className="mx-1 h-4 w-px shrink-0 bg-[#E8E8EC]" aria-hidden />
          <form action={cancelPendingRegistration} className="shrink-0">
            <button type="submit" className="h-8 cursor-pointer rounded-full px-3 font-medium text-[#4A4A55] transition-colors hover:bg-[#FDECEC] hover:text-[#E31B23]">
              Clear details
            </button>
          </form>
        </div>
      ) : null}

      <header className="mb-5 text-center sm:mb-6">
        <h1 className="text-[24px] font-semibold leading-8 tracking-[-0.02em] text-[#16161A] sm:text-[30px] sm:leading-9">
          {isAuthenticated && user ? `Welcome, ${user.name.split(" ")[0]}` : "Register Here"}
        </h1>
        <p className="mx-auto mt-1 max-w-xl text-[14px] leading-6 text-[#4A4A55]">
          {isAuthenticated
            ? "Choose how you want to take part."
            : "Pick the role that fits you. A free account takes a minute."}
        </p>

      </header>

      <RoleChooser groups={ACCOUNT_TYPES} />

      <div className="mt-6 flex flex-col items-center gap-1 border-t border-[#E8E8EC] pt-4 text-[14px] text-[#4A4A55] sm:flex-row sm:justify-center sm:gap-6">
        {!isAuthenticated ? (
          <p>
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-[#E31B23] hover:underline">
              Sign in
            </Link>
          </p>
        ) : null}
        <p>
          Not sure which role?{" "}
          <Link href="/how-it-works" className="font-semibold text-[#16161A] underline-offset-2 hover:underline">
            See how it works
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
