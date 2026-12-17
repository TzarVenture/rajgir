import { redirect } from "next/navigation";

/** The old static "offers" page: listings are now managed as packages. */
export default function TourismOffersPage() {
  redirect("/dashboard/tourism/packages");
}
