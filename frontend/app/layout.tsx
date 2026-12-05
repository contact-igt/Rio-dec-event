import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/montserrat/wght.css";
import "@fontsource-variable/mulish/wght.css";
import "./globals.css";
import { campaignName, competition, images } from "./content";

export const metadata: Metadata = {
  title: `${campaignName} | ${competition.organizer}`,
  description: "Celebrate the tradition of Margazhi with RIO Children's Hospital's three-week handmade Kolam competition.",
  icons: { icon: images.logo },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
