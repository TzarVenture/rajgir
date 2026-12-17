import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/components/ui/cn";
import { PortalIcon } from "@/components/icons/portal/PortalIcon";

/** Presentational building blocks for the member portal. Styling lives in (site)/portal-theme.css under `.pt`. */

export function PageHeader({
  title,
  subtitle,
  meta,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="pt-pagehead">
      <div className="min-w-0">
        <h1 className="pt-pagehead__title">{title}</h1>
        {subtitle ? <p className="pt-pagehead__sub">{subtitle}</p> : null}
        {meta ? <div className="pt-pagehead__meta">{meta}</div> : null}
      </div>
      {actions ? <div className="pt-pagehead__actions">{actions}</div> : null}
    </header>
  );
}

export function Panel({
  title,
  action,
  children,
  flush,
  className,
  id,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  /** No inner padding, for tables and row lists. */
  flush?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("pt-card", className)}>
      {title || action ? (
        <div className="pt-card__head">
          {title ? <h2 className="pt-card__title">{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      <div className={flush ? undefined : "pt-card__body"}>{children}</div>
    </section>
  );
}

export function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="pt-link">
      {children}
      <PortalIcon name="arrow" size={14} />
    </Link>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  icon,
  accent,
  href,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: string;
  accent?: boolean;
  href?: string;
}) {
  const body = (
    <>
      <div className="pt-kpi__label">
        {icon ? <PortalIcon name={icon} size={16} /> : null}
        {label}
      </div>
      <div className={cn("pt-kpi__value", accent && "pt-kpi__value--accent")}>{value}</div>
      {hint ? <div className="pt-kpi__hint">{hint}</div> : null}
    </>
  );
  return href ? (
    <Link href={href} className="pt-card pt-card--hover pt-kpi" style={{ textDecoration: "none" }}>
      {body}
    </Link>
  ) : (
    <div className="pt-card pt-kpi">{body}</div>
  );
}

export type StatusTone = "neutral" | "ok" | "warn" | "info" | "err" | "brand";

export function StatusBadge({ tone = "neutral", children }: { tone?: StatusTone; children: ReactNode }) {
  return <span className={cn("pt-badge", tone !== "neutral" && `pt-badge--${tone}`)}>{children}</span>;
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden className={cn("pt-skel", className)} style={{ height: 14, ...style }} />;
}

export interface Column<T> {
  key: string;
  header: string;
  numeric?: boolean;
  render: (row: T) => ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: ReactNode;
}) {
  if (rows.length === 0) return <div className="pt-card__body">{empty ?? "Nothing to show yet."}</div>;
  return (
    <div className="pt-tablewrap">
      <table className="pt-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.numeric ? "is-num" : undefined}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => (
                <td key={c.key} className={c.numeric ? "is-num" : undefined}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DefinitionList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="pt-dl">
      {items.map((i) => (
        <div key={i.label}>
          <dt>{i.label}</dt>
          <dd>{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface JourneyStep {
  key: string;
  label: string;
  hint?: string;
  state: "done" | "current" | "todo";
  href?: string;
}

/** The portal's signature: the runner's progress drawn as a course line with waypoints. */
export function Journey({ steps, title = "Your race journey" }: { steps: JourneyStep[]; title?: string }) {
  const done = steps.filter((s) => s.state === "done").length;
  return (
    <section className="pt-card pt-journey" aria-label={title}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="pt-card__title">{title}</h2>
        <span style={{ fontSize: 13, color: "var(--pt-mute)", fontVariantNumeric: "tabular-nums" }}>
          {done} of {steps.length} complete
        </span>
      </div>
      <ol className="pt-journey__track" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {steps.map((s) => {
          const inner = (
            <>
              <span className="pt-step__node">
                {s.state === "done" ? (
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M5.5 12.5l4 4 9-9" />
                  </svg>
                ) : (
                  <span style={{ height: 6, width: 6, borderRadius: "50%", background: "currentColor" }} />
                )}
              </span>
              <span>
                <span className="pt-step__label" style={{ display: "block" }}>{s.label}</span>
                {s.hint ? <span className="pt-step__hint" style={{ display: "block" }}>{s.hint}</span> : null}
              </span>
            </>
          );
          return (
            <li key={s.key} style={{ display: "contents" }}>
              {s.href ? (
                <Link href={s.href} className="pt-step" data-state={s.state} aria-current={s.state === "current" ? "step" : undefined}>
                  {inner}
                </Link>
              ) : (
                <div className="pt-step" data-state={s.state} aria-current={s.state === "current" ? "step" : undefined}>
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export type NoticeTone = "info" | "ok" | "warn" | "err";

const NOTICE_ICON: Record<NoticeTone, string> = { info: "help", ok: "check", warn: "alert", err: "alert" };

/**
 * Inline message. Tone is carried by a left rule and an icon, and the text always says what happened.
 * Replaces ui/Notice inside the portal.
 */
export function PortalNotice({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: NoticeTone;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div role={tone === "err" ? "alert" : "status"} className={cn("pt-notice", `pt-notice--${tone}`, className)}>
      <PortalIcon name={NOTICE_ICON[tone]} size={20} className="pt-notice__icon" />
      <div className="min-w-0">
        {title ? <p className="pt-notice__title">{title}</p> : null}
        {children ? <div className="pt-notice__body">{children}</div> : null}
      </div>
    </div>
  );
}

type ButtonVariant = "primary" | "secondary";

function buttonClass(variant: ButtonVariant, small?: boolean, className?: string) {
  return cn("pt-btn", variant === "primary" && "pt-btn--primary", small && "pt-btn--sm", className);
}

/** Portal button. `icon` is a PortalIcon key, never a react-icons component. */
export function PortalButton({
  variant = "secondary",
  small,
  icon,
  className,
  children,
  type = "button",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; small?: boolean; icon?: string }) {
  return (
    <button type={type} className={buttonClass(variant, small, className)} {...rest}>
      {icon ? <PortalIcon name={icon} size={16} /> : null}
      {children}
    </button>
  );
}

export function PortalLinkButton({
  href,
  variant = "secondary",
  small,
  icon,
  className,
  children,
}: {
  href: string;
  variant?: ButtonVariant;
  small?: boolean;
  icon?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant, small, className)}>
      {icon ? <PortalIcon name={icon} size={16} /> : null}
      {children}
    </Link>
  );
}

/** Centred empty or blocked state: says what is going on and offers the next step. */
export function StatePanel({
  icon,
  title,
  children,
  action,
}: {
  icon: string;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="pt-card pt-state">
      <span className="pt-state__icon">
        <PortalIcon name={icon} size={24} />
      </span>
      <h1 className="pt-state__title">{title}</h1>
      {children ? <p className="pt-state__text">{children}</p> : null}
      {action ? <div className="pt-state__action">{action}</div> : null}
    </section>
  );
}

export function ActionRow({
  icon,
  title,
  detail,
  href,
  trailing,
}: {
  icon: string;
  title: string;
  detail?: ReactNode;
  href?: string;
  trailing?: ReactNode;
}) {
  const body = (
    <>
      <span className="pt-row__icon">
        <PortalIcon name={icon} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="pt-row__title" style={{ display: "block" }}>{title}</span>
        {detail ? <span className="pt-row__detail" style={{ display: "block" }}>{detail}</span> : null}
      </span>
      {trailing ?? (href ? <PortalIcon name="chevron" size={16} style={{ color: "var(--pt-mute)" }} /> : null)}
    </>
  );
  return href ? (
    <Link href={href} className="pt-row">
      {body}
    </Link>
  ) : (
    <div className="pt-row">{body}</div>
  );
}
