"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import { LuArrowRight } from "react-icons/lu";
import { PHOTO } from "@/lib/home/rolePhotos";
import { LOOK } from "@/lib/home/roles";
import type { AccountType } from "@/lib/auth/roles";

/**
 * Compact role picker. Desktop: the three groups side by side, three short rows each, so all nine roles fit on one
 * screen. Below lg: a segmented control switches between the groups, so only three rows show at a time.
 */
export function RoleChooser({ groups }: { groups: AccountType[] }) {
  const [active, setActive] = useState(groups[0]?.id);

  return (
    <div>
      <div role="tablist" aria-label="Who is registering" className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-[#ECECF0] p-1 lg:hidden">
        {groups.map((g) => {
          const on = g.id === active;
          return (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setActive(g.id)}
              className={`h-10 rounded-lg px-1 text-[13px] font-semibold transition-colors ${on ? "bg-white text-[#16161A] shadow-sm" : "text-[#4A4A55] hover:text-[#16161A]"}`}
            >
              {g.id === "individual" ? "Individual" : g.id === "group" ? "Group" : "Business"}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-3 lg:gap-5">
        {groups.map((g, gi) => (
          <section key={g.id} role="tabpanel" aria-labelledby={`type-${g.id}`} className={g.id === active ? "block" : "hidden lg:block"}>
            <div className="mb-3 hidden lg:block">
              <h2 id={`type-${g.id}`} className="text-[18px] font-semibold leading-6 text-[#16161A]">
                {g.title}
              </h2>
            </div>

            <div className="space-y-2.5">
              {g.roles.map((role, ri) => {
                const look = LOOK[role.icon];
                const photo = PHOTO[role.icon];
                return (
                  <Link
                    key={role.value}
                    href={role.registerPath}
                    style={{ "--c": look.color, "--i": gi * 3 + ri } as CSSProperties}
                    className="group rj-rise flex items-center gap-3 rounded-xl border border-[#E8E8EC] bg-white p-2.5 transition-[border-color,box-shadow] duration-200 hover:border-[var(--c)] hover:shadow-[0_1px_2px_rgba(22,22,26,.04),0_4px_16px_rgba(22,22,26,.06)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--c)]"
                  >
                    <span className="relative block h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[#E8E8EC]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.src}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110"
                        style={{ objectPosition: photo.pos }}
                      />
                      <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[var(--c)]" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-semibold leading-6 text-[#16161A]">{role.title}</span>
                      <span className="mt-1 line-clamp-2 block text-[13px] leading-[18px] text-[#4A4A55]">{role.description}</span>
                    </span>
                    <LuArrowRight className="h-4 w-4 shrink-0 text-[#9A9AA6] transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--c)]" aria-hidden />
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
