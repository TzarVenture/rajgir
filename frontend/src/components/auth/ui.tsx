import type { ReactNode } from "react";

export const cardClass =
  "w-full";

export const inputClass =
  "w-full h-10 rounded-lg border border-[var(--rd-line)] bg-white px-3 text-[16px] sm:text-[14px] text-[var(--rd-ink)] placeholder-[var(--rd-mute)] outline-none transition focus:border-[#E31B23] focus:ring-2 focus:ring-[#E31B23]/15 aria-[invalid=true]:border-[#DC2626] aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-[#DC2626]/10";

export const primaryButtonClass =
  "w-full h-10 rounded-lg bg-[var(--rd-ink)] text-[14px] font-medium text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.99]";

export const secondaryButtonClass =
  "w-full h-10 rounded-lg border border-[var(--rd-line)] bg-white text-[14px] font-medium text-[var(--rd-text)] transition hover:border-[#9CA3AF] hover:bg-[#F9FAFB] disabled:cursor-not-allowed disabled:opacity-60";

export const headingClass = "text-[24px] font-semibold leading-8 tracking-tight text-[var(--rd-ink)]";

export const linkClass = "font-medium text-[#E31B23] hover:underline";

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="mb-1 block text-[13px] font-medium text-[var(--rd-text)]">{children}</span>;
}

export function FieldMessage({ id, error, hint }: { id: string; error?: string; hint?: ReactNode }) {
  if (error) {
    return (
      <p id={id} className="mt-1 text-[12px] leading-4 font-medium text-[#DC2626]">
        {error}
      </p>
    );
  }
  if (hint) {
    return (
      <p id={id} className="mt-1 text-[12px] leading-4 text-[var(--rd-mute)]">
        {hint}
      </p>
    );
  }
  return null;
}

export function Field({
  label,
  name,
  type = "text",
  placeholder,
  autoComplete,
  defaultValue,
  inputMode,
  maxLength,
  error,
  hint,
  autoFocus,
  onChange,
}: {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  defaultValue?: string;
  inputMode?: "text" | "numeric" | "tel" | "email" | "url";
  maxLength?: number;
  /** Message shown under the field and announced to screen readers. */
  error?: string;
  hint?: ReactNode;
  autoFocus?: boolean;
  onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const messageId = `${name}-message`;
  return (
    <label className="block text-left">
      <FieldLabel>{label}</FieldLabel>
      <input
        name={name}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        inputMode={inputMode}
        maxLength={maxLength}
        autoFocus={autoFocus}
        onChange={onChange}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        className={inputClass}
      />
      <FieldMessage id={messageId} error={error} hint={hint} />
    </label>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] leading-5 font-medium text-red-700">
      {message}
    </div>
  );
}

export function FormNotice({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] leading-5 font-medium text-emerald-800">
      {message}
    </div>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: ReactNode }) {
  return (
    <div className="mb-4 text-left">
      <h1 className={headingClass}>{title}</h1>
      {subtitle ? <p className="mt-1 text-[14px] leading-5 text-[var(--rd-mute)]">{subtitle}</p> : null}
    </div>
  );
}

/** Short highlighted note at the top of a form, e.g. which registration the person is working on. */
export function ContextBanner({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 rounded-lg border border-[var(--rd-line)] border-l-4 border-l-[#E31B23] bg-[#F7F7F8] px-3 py-2 text-[13px] leading-5 text-[var(--rd-ink)]">
      {children}
    </div>
  );
}
