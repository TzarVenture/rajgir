import { redirect } from "next/navigation";

/** Creating a community moved to the user panel; old links land there. */
export default function NewCommunityPage() {
  redirect("/dashboard/communities/new");
}
