/**
 * Visitor guide content for the Tourism page.
 * Static guide content: real Rajgir landmarks, food and travel tips. Bookable stays, packages, transfers and
 * tours come live from tourism partners (API: /tourism/packages), not from this file.
 */

export interface Place {
  name: string;
  blurb: string;
  tag: string;
}

export const TEMPLES_AND_SIGHTS: Place[] = [
  { name: "Vishwa Shanti Stupa", blurb: "Gleaming white peace pagoda on Ratnagiri Hill; the marathon start and finish line.", tag: "Race venue" },
  { name: "Griddhakuta (Vulture Peak)", blurb: "Where the Buddha is said to have taught the Lotus Sutra. A short, scenic climb.", tag: "Buddhist heritage" },
  { name: "Cyclopean Wall", blurb: "Remains of a roughly 2,500-year-old fortification of ancient Magadha.", tag: "Ancient history" },
  { name: "Venu Vana and Karanda Tank", blurb: "Bamboo grove and pond associated with the Buddha's stay in Rajgir.", tag: "Buddhist heritage" },
  { name: "Brahma Kund hot springs", blurb: "Natural hot springs and temples, visited by pilgrims for centuries.", tag: "Pilgrimage" },
  { name: "Nalanda ruins", blurb: "UNESCO World Heritage site of the ancient university, about 12 km away.", tag: "UNESCO site" },
];

export const ADVENTURE: Place[] = [
  { name: "Rajgir ropeway", blurb: "Chairlift up to the Vishwa Shanti Stupa with valley views.", tag: "Easy" },
  { name: "Glass bridge and nature safari", blurb: "Zoo safari and the glass bridge in the forest reserve.", tag: "Family" },
  { name: "Hill trekking", blurb: "Trails across the five hills of Rajgir; best in the early morning.", tag: "Moderate" },
];

export interface Listing {
  name: string;
  category: string;
  distance: string;
  note: string;
}

export const RESTAURANTS: Listing[] = [
  { name: "Litti chokha and Bihari thali", category: "Local cuisine", distance: "Rajgir market", note: "The classic pre-race carb meal is a lighter thali; save litti for after." },
  { name: "Race-eve pasta dinner", category: "Official event", distance: "Expo venue", note: "Available as an add-on at registration." },
  { name: "Tea and snack stalls", category: "Snacks", distance: "Near Kund Ground", note: "Open early on race morning." },
];

export interface Transport {
  mode: string;
  route: string;
  detail: string;
}

export const GETTING_HERE: Transport[] = [
  { mode: "Air", route: "Patna (PAT) or Gaya (GAY) airport", detail: "About 2 to 2.5 hours by road to Rajgir. Official AC shuttles run from both." },
  { mode: "Train", route: "Rajgir station, or Gaya / Patna Junction", detail: "Rajgir has a direct station; Patna Junction and Gaya Jn. are the main hubs." },
  { mode: "Road", route: "Patna - Bakhtiyarpur - Rajgir", detail: "Around 100 km by road. Buses and local taxis available." },
  { mode: "Local", route: "Auto, e-rickshaw and taxi", detail: "Fares are fixed per route at the stand; confirm before boarding." },
];

export const EMERGENCY = [
  { label: "National emergency", number: "112" },
  { label: "Ambulance", number: "108" },
  { label: "Police", number: "100" },
  { label: "Women helpline", number: "1091" },
];
