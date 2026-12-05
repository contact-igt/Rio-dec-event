import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/mulish";
import "@fontsource-variable/montserrat";
import "./globals.css";

export const metadata: Metadata = {
  title: "RIO Kolam | Administration",
  description: "Private administration workspace for the RIO Margazhi Kolam Competition.",
  referrer: "no-referrer",
  icons: { icon: "/images/rio-hospital-logo.png" },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
