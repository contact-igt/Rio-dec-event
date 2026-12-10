import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import "regenerator-runtime/runtime.js";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const require = createRequire(import.meta.url);
const fonts = ["latin", "latin-ext", "tamil"] as const;
export const prizeLabels = ["First Prize", "Second Prize", "Third Prize"] as const;

export async function winnerCertificate(name: string, participantId: string, week: number | "FINAL", place: number, demo = false) {
  const prize = prizeLabels[place - 1] ?? `Place ${place}`;
  const certificateId = `RIO-${demo ? "DEMO-" : ""}2026-${week === "FINAL" ? "FINAL" : `W${week}`}-P${place}-${participantId}`;
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const competition = week === "FINAL" ? "Mangaiyarum Margaliyum" : "RIO Margazhi Kolam Competition 2026";
  pdf.setTitle(`${competition} – Winner Certificate`);
  const [logo, bold, regular, ...nameFonts] = await Promise.all([
    readFile(new URL("../assets/rio-hospital-logo.png", import.meta.url)).then((data) => pdf.embedPng(data)),
    pdf.embedFont(StandardFonts.HelveticaBold),
    pdf.embedFont(StandardFonts.Helvetica),
    ...fonts.map((part) => readFile(require.resolve(`@fontsource/noto-sans-tamil/files/noto-sans-tamil-${part}-400-normal.woff`))
      .then((bytes) => pdf.embedFont(bytes))),
  ] as const);
  const available = nameFonts.map((font) => ({ font, points: new Set(font.getCharacterSet()) }));
  const runs: { text: string; font: typeof bold }[] = [];
  for (const { segment } of new Intl.Segmenter().segment(name.replace(/\s+/g, " ").trim().normalize("NFC"))) {
    const match = available.find(({ points }) => [...segment].every((char) => points.has(char.codePointAt(0)!)));
    if (!match) throw new Error("Unsupported certificate name characters");
    const previous = runs.at(-1);
    if (previous?.font === match.font) previous.text += segment;
    else runs.push({ text: segment, font: match.font });
  }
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
  center(competition, 355, 25, bold);
  center("Winner Certificate", 314, 21);
  const width = runs.reduce((sum, { font, text }) => sum + font.widthOfTextAtSize(text, 1), 0);
  const nameSize = Math.min(30, 570 / Math.max(1, width));
  let x = (720 - width * nameSize) / 2;
  for (const { text, font } of runs) {
    page.drawText(text, { x, y: 251, size: nameSize, font, color: navy });
    x += font.widthOfTextAtSize(text, nameSize);
  }
  center(`${prize} | ${week === "FINAL" ? "Final results" : `Week ${week}`}`, 204, 18, bold);
  center(`Registration ID: ${participantId}`, 172, 12);
  center(`Certificate ID: ${certificateId}`, 148, 12);
  center("Signature and sponsor acknowledgments pending approval", 86, 11);
  center(demo ? "CLIENT DEMO • NO OFFICIAL AWARD" : "DEMO TEMPLATE", 62, 10, bold);
  return { certificateId, bytes: await pdf.save() };
}
