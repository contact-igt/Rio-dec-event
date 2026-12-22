import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/montserrat/wght.css";
import "@fontsource-variable/mulish/wght.css";
import "./globals.css";
import { campaignName, competition, images } from "./content";
import { MetaPixelConsent } from "./meta-pixel";

const title = `${campaignName} | ${competition.organizer}`;
const description = `Celebrate the tradition of Margazhi with ${campaignName}, a Kolam competition presented by ${competition.organizer}.`;
const publicOrigin = new URL("https://event.riochildrenshospital.com");
const sharingImage = {
  url: new URL("/images/rio-season-2-social-v3.jpg", publicOrigin),
  width: 1200,
  height: 630,
  alt: "மங்கையரும் மார்கழியும் Season 2 by RIO Hospital, with a woman drawing a white Kolam",
};

export const metadata: Metadata = {
  metadataBase: publicOrigin,
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: { title, description, url: "/", type: "website", images: [{ ...sharingImage, type: "image/jpeg" }] },
  twitter: { card: "summary_large_image", title, description, images: [sharingImage] },
  icons: { icon: images.logo },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <MetaPixelConsent />
        {children}
      </body>
    </html>
  );
}
