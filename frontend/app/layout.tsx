import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/montserrat/wght.css";
import "@fontsource-variable/mulish/wght.css";
import "./globals.css";
import { campaignName, competition, images } from "./content";

const title = `${campaignName} | ${competition.organizer}`;
const description = `Celebrate the tradition of Margazhi with ${campaignName}, a Kolam competition presented by ${competition.organizer}.`;

export const metadata: Metadata = {
  metadataBase: new URL("https://rio-dec-event.vercel.app"),
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: { title, description, url: "/", type: "website" },
  twitter: { card: "summary", title, description },
  icons: { icon: images.logo },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
