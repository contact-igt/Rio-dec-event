type RoundDates = { status: "PLANNED" | "OPEN" | "CLOSED"; opensAt: Date; closesAt: Date };

export function scheduledRound<T extends RoundDates>(round: T, now: number): T {
  const status = round.status === "CLOSED" || now >= round.closesAt.getTime() ? "CLOSED"
    : now >= round.opensAt.getTime() ? "OPEN" : "PLANNED";
  return { ...round, status };
}
