import { Avatar } from "@/components/profile/Avatar";

/** A person's picture with a ring: red when there is something new, grey when all is seen, none without a status. */
export default function StatusRing({ name, src, ring }: { name: string; src: string | null | undefined; ring: "new" | "seen" | "none" }) {
  const colour = { new: "ring-[var(--rd-accent)]", seen: "ring-[#C9C9D1]", none: "ring-transparent" }[ring];
  return <Avatar name={name} src={src} size="lg" className={`ring-2 ring-offset-2 ring-offset-white ${colour}`} />;
}
