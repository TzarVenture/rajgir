import { Reveal } from "./Reveal";

/** Small label, one 26px heading and a short line. Shared by every homepage section (see design_final.md). */
export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  align = "left",
  eyebrowColor = "var(--rd-accent)",
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  align?: "center" | "left";
  eyebrowColor?: string;
}) {
  const center = align === "center";
  return (
    <Reveal className={`mb-8 ${center ? "text-center" : ""}`}>
      <span className="rd-label" style={{ color: eyebrowColor }}>
        {eyebrow}
      </span>
      <h2 className="rd-h2 mt-1">{title}</h2>
      {subtitle ? <p className={`mt-1.5 max-w-xl text-[15px] leading-6 ${center ? "mx-auto" : ""}`}>{subtitle}</p> : null}
    </Reveal>
  );
}
