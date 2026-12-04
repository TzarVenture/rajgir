import { HomePage } from "@/components/home/HomePage";
import { loadRaceCategories } from "@/lib/raceCategories.server";

/**
 * Homepage. Race categories are loaded here on the server from the race_categories table (admin
 * console > Events), so the first paint already shows the real races, fees and age limits.
 */
export default async function RealMarathonHomePage() {
  const { ok, categories } = await loadRaceCategories();
  return <HomePage categories={categories} categoriesAvailable={ok} />;
}
