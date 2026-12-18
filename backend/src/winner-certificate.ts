import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import "regenerator-runtime/runtime.js";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const require = createRequire(import.meta.url);
const fonts = ["latin", "latin-ext", "tamil"] as const;
export const prizeLabels = ["First Prize", "Second Prize", "Third Prize"] as const;

export function certificateOnHold(competitionId: string | undefined) {
  const held = process.env.RIO_EVENT_CERTIFICATE_HOLD_COMPETITION_ID;
  return Boolean(held && competitionId && held.toLowerCase() === competitionId.toLowerCase());
}

export async function winnerCertificate(name: string, participantId: string, week: number | "FINAL", place: number, demo = false,
  event?: { id: string; name: string }) {
  const prize = prizeLabels[place - 1] ?? `Place ${place}`;
  const certificateId = `RIO-${demo ? "DEMO-" : ""}${event?.id ?? "2026"}-${week === "FINAL" ? "FINAL" : `W${week}`}-P${place}-${participantId}`;
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const competition = event?.name ?? (week === "FINAL" ? "Mangaiyarum Margaliyum" : "RIO Margazhi Kolam Competition 2026");
  pdf.setTitle(`${competition} – Winner Certificate`);
  const [logo, bold, regular, ...nameFonts] = await Promise.all([
    readFile(new URL("../assets/rio-hospital-logo.png", import.meta.url)).then((data) => pdf.embedPng(data)),
    pdf.embedFont(StandardFonts.HelveticaBold),
    pdf.embedFont(StandardFonts.Helvetica),
    ...fonts.map((part) => readFile(require.resolve(`@fontsource/noto-sans-tamil/files/noto-sans-tamil-${part}-400-normal.woff`))
      // Fontkit subsets the webfont into an SFNT program that PDF readers can load.
      .then((bytes) => pdf.embedFont(bytes, { subset: true }))),
  ] as const);
  const available = nameFonts.map((font) => ({ font, points: new Set(font.getCharacterSet()) }));
  const page = pdf.addPage([720, 510]);
  const navy = rgb(0.09, 0.13, 0.29);
  const pink = rgb(0.98, 0.93, 0.95);
  page.drawRectangle({ x: 26, y: 26, width: 668, height: 458, borderWidth: 2, borderColor: navy });
  page.drawRectangle({ x: 40, y: 392, width: 640, height: 76, color: pink });
  const size = logo.scaleToFit(165, 56);
  page.drawImage(logo, { ...size, x: (720 - size.width) / 2, y: 402 });
  const center = (text: string, y: number, size: number, font = regular) => {
    page.drawText(text, { x: (720 - font.widthOfTextAtSize(text, size)) / 2, y, size, font, color: navy });
  };
  const centerName = (text: string, y: number, maxSize: number) => {
    const runs: { text: string; font: typeof bold }[] = [];
    for (const { segment } of new Intl.Segmenter().segment(text.replace(/\s+/g, " ").trim().normalize("NFC"))) {
      const match = available.find(({ points }) => [...segment].every((char) => points.has(char.codePointAt(0)!)));
      if (!match) throw new Error("Unsupported certificate name characters");
      const previous = runs.at(-1);
      if (previous?.font === match.font) previous.text += segment;
      else runs.push({ text: segment, font: match.font });
    }
    const width = runs.reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.text, 1), 0);
    const size = Math.min(maxSize, 570 / Math.max(1, width));
    let x = (720 - width * size) / 2;
    for (const run of runs) {
      page.drawText(run.text, { x, y, size, font: run.font, color: navy });
      x += run.font.widthOfTextAtSize(run.text, size);
    }
  };
  if (event) centerName(competition, 355, 25);
  else center(competition, 355, 25, bold);
  center("Winner Certificate", 314, 21);
  centerName(name, 251, 30);
  center(`${prize} | ${week === "FINAL" ? "Final results" : `Week ${week}`}`, 204, 18, bold);
  center(`Registration ID: ${participantId}`, 172, 12);
  center(`Certificate ID: ${certificateId}`, 148, 12);
  center("Signature and sponsor acknowledgments pending approval", 86, 11);
  center(demo ? "CLIENT DEMO • NO OFFICIAL AWARD" : "DEMO TEMPLATE", 62, 10, bold);
  return { certificateId, bytes: await pdf.save() };
}
