export type ImageKind = "MAIN" | "VERIFICATION";
export type StaffProfile = { email: string; role: "ADMIN" | "JUDGE"; displayName?: string; judging?: boolean; clientWorkflow?: boolean; weeklyScoring?: boolean };
export type Round = {
  number: number; exclusiveFinal?: boolean; opensAt: string; closesAt: string; status: "PLANNED" | "OPEN" | "CLOSED";
  _count: { submissions: number };
};
export type Person = {
  publicId: string; name: string; age: number; whatsapp: string; email: string | null; locality: string; createdAt: string;
  _count: { submissions: number };
};
export type PersonDetail = Person & { relationName: string; address: string; consentAt: string; instagramConfirmedAt?: string | null;
  photoUsageConsent?: boolean | null; photoUsageRecordedAt?: string | null;
  instagramProfileUrl?: string | null; instagramUsername?: string | null;
  instagramStatus?: "PENDING" | "VERIFIED" | "NOT_FOLLOWING"; instagramReviewedAt?: string | null };
export type Entry = {
  publicId: string; submissionId?: string; participant: { publicId: string; name: string }; round: { number: number; exclusiveFinal?: boolean }; slot: number;
  submittedAt: string; score?: number | null; status: "SUBMITTED"; reviewStatus?: "Reviewed" | "Pending" | "Pending Review" | "Draft Score" | "Scored" | "Shortlisted" | "Not Shortlisted"; images: { kind: ImageKind }[];
};
export const roundLabel = (round: Pick<Round, "number" | "exclusiveFinal">) => round.exclusiveFinal ? "Final round" : `Week ${round.number}`;
export const entryReference = (entry: Entry) => entry.submissionId ?? entry.publicId;
export const submissionReferencePattern = /^RIO(?:-(?:DEMO-)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|\d{3,19}-W[1-9]\d{0,3}-(?:0[1-9]|[1-9]\d{1,9}))$/i;
export type EntryDetail = Omit<Entry, "participant"> & { participant: PersonDetail; previous: string | null; next: string | null;
  photoCheckStatus?: "PENDING" | "COMPLETE" | "FAILED" | "PARTIAL";
  photoMatches?: { entry: string; week: number; kind: ImageKind; sourceKind: ImageKind; exact: boolean; similar: boolean; filename: boolean; accessible: boolean }[] };
export type ParticipantDetail = PersonDetail & {
  submissions: Entry[]; page: number; limit: number;
  weeks: { week: number; completed: number; remaining: number | null }[];
};
export type Page<T> = { rows: T[]; total: number; page: number; limit: number };
export type Dashboard = { participants: number; submissions: number; rounds: Round[]; recent: Entry[]; currentRound: number | null };

export class AdminError extends Error {
  constructor(readonly status: number, readonly code?: string, readonly fields?: Record<string,string>) { super("Admin request failed"); }
}

export const competitionSelectionKey = "rio-admin-view-competition";

export function selectedCompetition() {
  return typeof window === "undefined" ? null : window.localStorage.getItem(competitionSelectionKey);
}

export function adminAsset(path:string, competitionId:string | null = selectedCompetition()) {
  return "/api/admin"+path+(competitionId ? (path.includes("?") ? "&" : "?")+"viewCompetition="+encodeURIComponent(competitionId) : "");
}

export async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const selection = selectedCompetition();
  if (selection) headers.set("X-RIO-View-Competition",selection);
  const response = await fetch("/api/admin" + path, { cache:"no-store",...init,headers });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new AdminError(response.status, typeof error?.code === "string" ? error.code : undefined,
      error?.fields && typeof error.fields === "object" ? error.fields : undefined);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const date = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const timestamp = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const shortDate = (value: string) => date.format(new Date(value));
export const dateTime = (value: string) => timestamp.format(new Date(value));
