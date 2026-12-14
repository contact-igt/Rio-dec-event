const midnight = (date: string) => `${date}T00:00:00+05:30`;

export const rioEventSchedule = {
  name: "Mangaiyarum Margaliyum",
  startsAt: midnight("2026-12-16"),
  endsAt: midnight("2027-01-16"),
  weeks: [
    ["2026-12-16", "2026-12-27"],
    ["2026-12-27", "2027-01-03"],
    ["2027-01-03", "2027-01-10"],
  ].map(([opens, closes], index) => ({
    week: index + 1, opensAt: midnight(opens), closesAt: midnight(closes),
    publishAfter: midnight(closes), limit: 10,
  })),
  finalOpensAt: midnight("2027-01-11"),
  finalClosesAt: midnight("2027-01-16"),
  finalReviewOpensAt: midnight("2027-01-16"),
  finalShortlistSelectAt: midnight("2027-01-16"),
  finalShortlistAt: midnight("2027-01-16"),
  resultsAt: midnight("2027-01-17"),
  finalShortlistLimit: 10,
  finalEntryPolicy: "ONCE",
  winnerCount: 3,
  prizes: [
    { position: 1, title: "Refrigerator", details: "பிரிட்ஜ்", visible: true },
    { position: 2, title: "32-inch LED TV", details: "32″ LED டிவி", visible: true },
    { position: 3, title: "Silk Saree", details: "பட்டுச் சேலை", visible: true },
  ],
} as const;
