import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/montserrat/wght.css";
import "@fontsource-variable/mulish/wght.css";
import "./globals.css";
import { campaignName, competition, images } from "./content";

const title = `${campaignName} | ${competition.organizer}`;
const description = `Celebrate the tradition of Margazhi with ${campaignName}, a Kolam competition presented by ${competition.organizer}.`;
const sharingImage = {
  url: "/images/rio-season-2-social-v1.jpg",
  width: 1200,
  height: 630,
  alt: "Mangaiyarum Margaliyum Season 2 digital Kolam competition by RIO Hospital",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://rio-dec-event.vercel.app"),
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: { title, description, url: "/", type: "website", images: [{ ...sharingImage, type: "image/jpeg" }] },
  twitter: { card: "summary_large_image", title, description, images: [sharingImage] },
  icons: { icon: images.logo },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
