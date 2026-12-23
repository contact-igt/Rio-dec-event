export type CompetitionPollIdentity = {
  reusable?: boolean;
  active: boolean;
  id?: string;
  activeRound?: number;
};

/**
 * Preserves the last valid reusable competition snapshot on transient poll errors
 * so background network failures do not clear competition identity or unmount forms.
 */
export function reconcileCompetitionPollFailure<T extends CompetitionPollIdentity>(
  previous: T | undefined,
): T | undefined {
  return previous?.reusable ? previous : undefined;
}

/**
 * Advances the RegistrationDraftProvider key without remounting on initial load:
 * - Starts as "owned" (or "standard" when not owned).
 * - Records the first observed valid competition identity ("id:round") while keeping
 *   the current key, so initial load completion never unmounts an in-progress form.
 * - Only changes the key when a subsequent response introduces a different valid identity.
 */
export function advanceCompetitionDraftKey(
  tracker: { key: string; initialIdentity?: string },
  state: Pick<CompetitionPollIdentity, "id" | "activeRound"> | undefined,
): string {
  const id = state?.id;
  const round = state?.activeRound;
  if (!id && round === undefined) {
    return tracker.key;
  }
  const identity = `${id ?? ""}:${round ?? ""}`;
  if (tracker.initialIdentity === undefined) {
    tracker.initialIdentity = identity;
    return tracker.key;
  }
  if (tracker.key === "owned" && identity === tracker.initialIdentity) {
    return tracker.key;
  }
  tracker.key = identity;
  return tracker.key;
}
