import type { Metadata } from "next";
import { CompetitionLanding } from "./competition-landing";

export const metadata: Metadata = { referrer: "no-referrer" };

export default function Home() {
  return <CompetitionLanding publicOnly />;
}
