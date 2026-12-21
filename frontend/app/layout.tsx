import type { Metadata } from "next";
import Script from "next/script";
import type { ReactNode } from "react";
import "@fontsource-variable/montserrat/wght.css";
import "@fontsource-variable/mulish/wght.css";
import "./globals.css";
import { campaignName, competition, images } from "./content";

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
        <Script id="meta-pixel" strategy="afterInteractive">{`
          !function(f,b,e,v,n,t,s)
          {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
          n.callMethod.apply(n,arguments):n.queue.push(arguments)};
          if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
          n.queue=[];t=b.createElement(e);t.async=!0;
          t.src=v;s=b.getElementsByTagName(e)[0];
          s.parentNode.insertBefore(t,s)}(window, document,'script',
          'https://connect.facebook.net/en_US/fbevents.js');
          fbq('init', '2209604346605021');
          fbq('track', 'PageView');
        `}</Script>
        <noscript>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            height="1"
            width="1"
            style={{ display: "none" }}
            src="https://www.facebook.com/tr?id=2209604346605021&ev=PageView&noscript=1"
            alt=""
          />
        </noscript>
        {children}
      </body>
    </html>
  );
}
