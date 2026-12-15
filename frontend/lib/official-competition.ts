const competitionId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export function isOfficialCompetition(snapshot: unknown) {
  if (!snapshot || typeof snapshot !== "object") return false;
  const event = snapshot as { id?: unknown; demo?: unknown; reusable?: unknown; officialSeason?: unknown };
  return event.officialSeason === true && typeof event.id === "string" && competitionId.test(event.id) &&
    event.demo === false && event.reusable === true;
}

export function officialRegistrationAllowed(
  snapshot: { id?: string; active?: boolean; registrationOpen?: boolean; finalSubmissionOpen?: boolean },
  operation: "registrations" | "member-status",
  input: unknown,
) {
  if (!isOfficialCompetition(snapshot) || !snapshot.active || !input || typeof input !== "object") return false;
  const { competitionId, profile } = input as { competitionId?: unknown; profile?: unknown };
  if (operation === "registrations") return snapshot.registrationOpen === true && competitionId === snapshot.id;
  return (snapshot.registrationOpen === true || snapshot.finalSubmissionOpen === true) &&
    (competitionId === snapshot.id || competitionId === undefined && profile === undefined);
}

export async function fetchCompetitionSnapshot(upstream: string) {
  const result = await fetch(upstream + "/api/event/winners?workflow=1", {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
  });
  if (!result.ok) throw new Error("Competition details unavailable");
  return await result.json();
}
