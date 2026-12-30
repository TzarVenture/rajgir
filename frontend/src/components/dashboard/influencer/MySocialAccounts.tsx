"use client";

import { addMySocialAccount, removeMySocialAccount, updateMySocialAccount } from "@/app/actions/influencer";
import { SocialAccounts } from "@/components/influencer/SocialAccounts";
import type { ApiSocialAccount } from "@/lib/api";

const actions = { add: addMySocialAccount, update: updateMySocialAccount, remove: removeMySocialAccount };

export function MySocialAccounts(props: { accounts: ApiSocialAccount[]; youtubeAuto: boolean; readOnly: boolean }) {
  return <SocialAccounts {...props} actions={actions} />;
}
