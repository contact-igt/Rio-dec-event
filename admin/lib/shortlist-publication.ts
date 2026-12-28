export type PublicationStatus = {
  limit: number; pending: number; eligible: number; selected: string[]; canPublish: boolean;
  publishBlockers?: string[]; publishFrom?: string; canConfirmUnscored?: boolean;
};

export function unscoredStatement(count: number) {
  return count === 1 ? "The 1 unscored entry was reviewed and not selected." : `All ${count} unscored entries were reviewed and not selected.`;
}

// The server decides whether publishing is allowed. This only words the reasons it returns.
export function publicationReasons(data: PublicationStatus, formatDate: (value: string) => string): string[] {
  // An older backend returns no reasons, so keep the general explanation during a staged release.
  if (!data.publishBlockers) return data.canPublish ? [] :
    ["Publication opens after all entries are scored, submissions close and the scheduled publication time arrives."];
  const required = Math.min(data.limit, data.eligible);
  const reasons: Record<string, string> = {
    PUBLICATION_DISABLED: "Setting off: shortlist selection and publishing are turned off on the server. Ask the technical team to set RIO_EVENT_PUBLICATION_ENABLED to true.",
    ACCESS_ENDED: "Access ended: the competition access period is over.",
    COMPETITION_NOT_ACTIVE: "Competition not active: shortlists can be published only while the competition is active or paused.",
    ENTRIES_PENDING: `Entries pending: ${data.pending} ${data.pending === 1 ? "entry still needs a final score" : "entries still need a final score"}.`,
    UNSCORED_CONFIRMATION_REQUIRED: `Entries unscored: ${data.pending} ${data.pending === 1 ? "entry has" : "entries have"} no final score. ${data.canConfirmUnscored
      ? "Confirm below that they were reviewed and not selected." : "You can confirm that they were reviewed and not selected once publishing opens."}`,
    DATE_NOT_REACHED: `Date not reached: publishing opens on ${data.publishFrom ? formatDate(data.publishFrom) : "the scheduled date"} (IST).`,
    PLACES_UNFILLED: `Places unfilled: ${data.selected.length} of ${required} available ${required === 1 ? "place" : "places"} selected.`,
    SELECTION_REQUIRED: "No entries selected: choose at least one recommended entry.",
    SELECTION_CHANGED: "Selection out of date: review the change shown below and save the selection again.",
  };
  return data.publishBlockers.map((code) => reasons[code] ?? "Publishing is currently unavailable. Refresh the page and try again.");
}
