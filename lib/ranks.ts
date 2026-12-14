// Ranks, shared by the server (lib/accounts.ts counts the points) and the page (the bars, the profile's ladder).
// Points: time in voice with someone else, chat (capped a day) and days you came by.
export const RANKS = [
  { name: "New face", at: 0 },
  { name: "Drops by", at: 50 },
  { name: "Regular", at: 300 },
  { name: "Fixture", at: 1000 },
  { name: "Part of the furniture", at: 2500 },
  { name: "Landlord", at: 5000 },
] as const;
export const VOICE_PER_HOUR = 10, PER_MESSAGE = 1, MESSAGES_A_DAY = 30, PER_DAY = 5;
