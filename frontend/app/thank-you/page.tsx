import type { Metadata } from "next";
import { ThankYouClient } from "./thank-you-client";

export const metadata: Metadata = {
  title: "Registration Confirmation | Mangaiyarum Margazhiyum",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function ThankYouPage() {
  return <ThankYouClient />;
}
