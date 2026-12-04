// Every piece of server data is cached by React Query under one of these keys.
// Changing data on the server (a play) means invalidating the matching key,
// and React Query refetches every screen that shows it, automatically.
//
//   ["wallet"]              → the balance card on Play
//   ["games", "lucky-box"]  → stakes + multipliers
//   ["plays"]               → History list (infinite) and "Last play" card
export const queryKeys = {
  wallet: ["wallet"] as const,
  game: (slug: "lucky-box") => ["games", slug] as const,
  plays: ["plays"] as const,
};

export const mutationKeys = {
  play: ["play", "lucky-box"] as const,
};
