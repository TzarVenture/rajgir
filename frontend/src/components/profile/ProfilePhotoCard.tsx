"use client";

import { useState } from "react";
import { LuCamera } from "react-icons/lu";
import { Avatar } from "@/components/profile/Avatar";
import { AvatarUploader } from "@/components/profile/AvatarUploader";
import { Button } from "@/components/ui";

/**
 * Profile photo card for every user portal's /profile page.
 * Reuses AvatarUploader (/api/profile/avatar) so runners, volunteers,
 * clubs, schools, corporates, influencers and partners can add or update
 * their photo directly from their profile settings page.
 */
export function ProfilePhotoCard({
  name,
  avatarUrl,
}: {
  name: string;
  avatarUrl?: string | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-charcoal-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="flex items-center gap-4 min-w-0">
        <Avatar
          name={name}
          src={avatarUrl}
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#F0343C] to-[#CF1018] text-lg font-bold text-white ring-2 ring-charcoal-100"
        />
        <div className="min-w-0">
          <h2 className="text-base font-bold text-charcoal-900">Profile photo</h2>
          <p className="mt-0.5 text-xs sm:text-sm text-charcoal-600">
            {avatarUrl
              ? "Shown on your portal header, community chats, and participant badge."
              : "Add a photo so teammates and coordinators recognize you across portals and chats."}
          </p>
        </div>
      </div>

      <div className="shrink-0">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={LuCamera}
          onClick={() => setOpen(true)}
        >
          {avatarUrl ? "Change photo" : "Add photo"}
        </Button>
      </div>

      <AvatarUploader
        open={open}
        onClose={() => setOpen(false)}
        name={name}
        currentUrl={avatarUrl}
      />
    </div>
  );
}
