import "server-only";
import type { Dashboard, Entry, EntryDetail, Page, ParticipantDetail, Person, PersonDetail, Round } from "./api";
import { imageCredits } from "./data";

const currentRound = 2;
const participants: PersonDetail[] = ["Asha", "Divya", "Janani", "Kavya", "Lakshmi", "Meera", "Nila", "Priya", "Revathi"].map((name, index) => {
  const timestamp = new Date(Date.UTC(2026, 10, 18 + index, 5, 30)).toISOString();
  return {
    publicId: `RIO${String(index + 1).padStart(3, "0")}`,
    name: `${name} (Sample)`, age: 24 + 2 * index, whatsapp: `+91 XXXXX X${1201 + index}`,
    email: `${name.toLowerCase()}@example.invalid`, locality: ["Sample North", "Sample Central", "Sample South"][index % 3],
    relationName: "Fictional contact", address: `${index + 1} Sample Street`, createdAt: timestamp, consentAt: timestamp,
    _count: { submissions: 0 },
  };
});
const entries: Entry[] = participants.flatMap(({ publicId, name }, index): Entry[] => {
  if (index === 8) return [];
  const rounds = index < 4 ? [1, 2, ...(index === 0 ? [2] : [])] : [2];
  return rounds.map((number, attempt): Entry => ({
    publicId: `RIO-DEMO-00000000-0000-4000-8000-${String((index + 1) * 10 + attempt).padStart(12, "0")}`,
    submissionId: `${publicId}-W${number}-0${attempt === 2 ? 2 : 1}`,
    participant: { publicId, name }, round: { number }, slot: attempt === 2 ? 2 : 1, status: "SUBMITTED",
    submittedAt: `${number === 1 ? "2026-11-28" : "2026-12-05"}T05:${30 + index * 3 + attempt}:00.000Z`,
    images: [{ kind: "MAIN" }, { kind: "VERIFICATION" }],
  }));
}).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

for (const person of participants) person._count.submissions = entries.filter((entry) => entry.participant.publicId === person.publicId).length;

const rounds: Round[] = ["CLOSED", "OPEN", "PLANNED"].map((status, index) => ({
  number: index + 1, status: status as Round["status"],
  opensAt: new Date(Date.UTC(2026, 11, 15 + index * 7, 18, 30)).toISOString(),
  closesAt: new Date(Date.UTC(2026, 11, 22 + index * 7, 18, 30)).toISOString(),
  _count: { submissions: entries.filter((entry) => entry.round.number === index + 1).length },
}));

function listOptions(query: URLSearchParams, gallery: boolean) {
  const page = query.get("page") ?? "1";
  const limit = query.get("limit") ?? "12";
  const q = query.get("q") ?? "";
  const round = query.get("round");
  const sort = query.get("sort");
  const allowed = new Set(["page", "limit", "q", ...(gallery ? ["round", "sort"] : [])]);
  if (Array.from(query.keys()).some((key) => !allowed.has(key) || query.getAll(key).length > 1) ||
      !/^[1-9]\d{0,3}$/.test(page) || !/^(?:[1-9]|[12]\d|30)$/.test(limit) || q.length > 100 || /[\u0000-\u001f]/.test(q) ||
      (round !== null && !/^[1-9]\d{0,8}$/.test(round)) || (sort !== null && sort !== "newest" && sort !== "oldest")) return undefined;
  return { page: Number(page), limit: Number(limit), q: q.trim().toLowerCase(), round: round ? Number(round) : undefined, sort };
}

function pageOf<T>(rows: T[], { page, limit }: { page: number; limit: number }): Page<T> {
  return { rows: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit };
}

function publicPerson({ publicId, name, age, whatsapp, email, locality, createdAt, _count }: PersonDetail): Person {
  return { publicId, name, age, whatsapp, email, locality, createdAt, _count };
}

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const missing = () => Response.json({ code: "NOT_FOUND" }, { status: 404, headers });
const invalid = () => Response.json({ code: "INVALID_QUERY" }, { status: 400, headers });

export function demoRead(path: string[], query: URLSearchParams) {
  const [group, id, , kind] = path;
  if (group === "dashboard") {
    const data: Dashboard = { participants: participants.length, submissions: entries.length, rounds, currentRound, recent: entries.slice(0, 5) };
    return Response.json(data, { headers });
  }
  if (group === "rounds") return Response.json({ rows: rounds, currentRound }, { headers });
  if (group === "participants") {
    const options = listOptions(query, false);
    if (!options) return invalid();
    if (!id) {
      const { q } = options;
      const phone = q.replace(/[\s()+-]/g, "");
      const people = [...participants].reverse().filter((person) => person.name.toLowerCase().includes(q) || person.publicId.toLowerCase().includes(q) ||
        (/^(?=.*\d)[\dx]+$/.test(phone) && person.whatsapp.toLowerCase().replace(/[+\s]/g, "").includes(phone)));
      return Response.json(pageOf(people.map(publicPerson), options), { headers });
    }
    const person = participants.find((candidate) => candidate.publicId === id);
    if (!person) return missing();
    const history = entries.filter((entry) => entry.participant.publicId === id);
    const weeks = rounds.map(({ number }) => {
      const completed = history.filter((entry) => entry.round.number === number).length;
      return { week: number, completed, remaining: number === currentRound ? Math.max(0, 2 - completed) : null };
    });
    const data: ParticipantDetail = { ...person, weeks, submissions: pageOf(history, options).rows, page: options.page, limit: options.limit };
    return Response.json(data, { headers });
  }
  if (!id) {
    const options = listOptions(query, true);
    if (!options) return invalid();
    const rows = entries.filter((entry) => (!options.round || entry.round.number === options.round) &&
      [entry.publicId, entry.submissionId ?? "", entry.participant.publicId, entry.participant.name].some((value) => value.toLowerCase().includes(options.q)));
    return Response.json(pageOf(options.sort === "oldest" ? rows.reverse() : rows, options), { headers });
  }
  const entry = entries.find((candidate) => candidate.publicId === id || candidate.submissionId === id);
  if (!entry) return missing();
  if (kind) {
    const image = kind === "VERIFICATION" ? imageCredits[2] : imageCredits[entry.slot % 2];
    return new Response(null, { status: 302, headers: { ...headers, Location: image.src } });
  }
  const participant = participants.find((person) => person.publicId === entry.participant.publicId);
  if (!participant) return missing();
  const related = entries.filter((candidate) => candidate.round.number === entry.round.number);
  const position = related.indexOf(entry);
  const data: EntryDetail = { ...entry, participant, previous: related[position - 1]?.publicId ?? null, next: related[position + 1]?.publicId ?? null };
  return Response.json(data, { headers });
}
