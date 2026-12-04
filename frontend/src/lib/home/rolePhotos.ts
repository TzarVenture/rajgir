import type { HomeRoleId } from "./roles";

/** Real event photos per role (the library has six, so a few roles share one with a different crop). */
export const PHOTO: Record<HomeRoleId, { src: string; pos: string }> = {
  runner: { src: "/images/runnerCard.jpg", pos: "50% 40%" },
  volunteer: { src: "/images/volunteerCard.jpg", pos: "50% 30%" },
  influencer: { src: "/images/home/hero-scene.jpg", pos: "20% 60%" },
  team: { src: "/images/home/tile-runners.jpg", pos: "50% 50%" },
  corporate: { src: "/images/home/tile-valley.jpg", pos: "20% 60%" },
  school: { src: "/images/home/tile-runners.jpg", pos: "85% 70%" },
  sponsor: { src: "/images/home/hero-scene.jpg", pos: "80% 50%" },
  vendor: { src: "/images/home/tile-valley.jpg", pos: "80% 50%" },
  tourism: { src: "/images/home/tile-heritage.jpg", pos: "50% 40%" },
};
