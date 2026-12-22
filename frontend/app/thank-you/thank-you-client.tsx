"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Header } from "../header";
import { AdConsentPreference } from "../meta-pixel";
import { Bilingual, RegistrationText } from "../registration-copy";
import {
  clearThankYouConfirmation,
  formatConfirmationReceiptText,
  readThankYouConfirmation,
  type ThankYouConfirmation,
} from "../../lib/thank-you-handoff";

type CopyTarget = "publicId" | "submissionId" | "returningCode";

export function ThankYouClient() {
  const [confirmation, setConfirmation] = useState<ThankYouConfirmation | undefined>(undefined);
  const [checked, setChecked] = useState(false);
  const [copied, setCopied] = useState<CopyTarget | undefined>(undefined);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const found = readThankYouConfirmation(window.sessionStorage);
      setConfirmation(found);
      setChecked(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (checked) {
      headingRef.current?.focus();
    }
  }, [checked]);

  async function copyValue(target: CopyTarget, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(target);
      window.setTimeout(() => {
        setCopied((current) => (current === target ? undefined : current));
      }, 2500);
    } catch {
      // Clipboard API may be blocked in restricted contexts; leave value visible for manual copy.
    }
  }

  function downloadConfirmation() {
    if (!confirmation) return;
    const blob = new Blob([formatConfirmationReceiptText(confirmation)], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rio-kolam-confirmation-${confirmation.publicId}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div id="top" className="page-frame">
      <Header />
      <main id="main-content" className="landing">
        <section className="section thank-you-section" aria-labelledby="thank-you-heading">
          <div className="shell thank-you-shell">
            {!checked ? (
              <section className="registration registration-confirmation" aria-busy="true">
                <h1 id="thank-you-heading" ref={headingRef} tabIndex={-1}>
                  <Bilingual tamil="உறுதிப்படுத்தல் ஏற்றப்படுகிறது…">Loading confirmation…</Bilingual>
                </h1>
              </section>
            ) : !confirmation ? (
              <section className="registration registration-confirmation" aria-labelledby="thank-you-heading">
                <h1 id="thank-you-heading" ref={headingRef} tabIndex={-1}>
                  <Bilingual tamil="சமீபத்திய சமர்ப்பிப்பு உறுதிப்படுத்தல் இல்லை">
                    No recent submission confirmation found
                  </Bilingual>
                </h1>
                <p>
                  <Bilingual tamil="இந்த உலாவியில் உறுதிப்படுத்தப்பட்ட போட்டிப் பதிவு எதுவும் இல்லை. புதிய கோலத்தைப் பதிவு செய்ய அல்லது ஏற்கெனவே பதிவு செய்திருந்தால் உங்கள் மறுபதிவுக் குறியீட்டைப் பயன்படுத்த கீழே செல்லுங்கள்.">
                    No confirmed competition submission was found in this browser session. Start a new entry or use your returning code on the registration page.
                  </Bilingual>
                </p>
                <div className="thank-you-actions">
                  <a className="button" href="/registration#registration">
                    <Bilingual tamil="பதிவுப் பக்கத்திற்குச் செல்லவும்">Go to Registration</Bilingual>
                  </a>
                  <Link className="button secondary" href="/">
                    <Bilingual tamil="முகப்புப் பக்கத்திற்குத் திரும்பவும்">Back to Event Website</Bilingual>
                  </Link>
                </div>
              </section>
            ) : (
              <section className="registration registration-confirmation" aria-labelledby="thank-you-heading">
                <h1 id="thank-you-heading" ref={headingRef} tabIndex={-1}>
                  <RegistrationText
                    text={confirmation.returning ? "Entry submitted successfully!" : "Thank you for registering!"}
                  />
                </h1>
                <p>
                  <RegistrationText text="Your entry has been submitted successfully." />
                </p>
                {confirmation.final && confirmation.remaining === 0 && (
                  <p role="status">
                    <RegistrationText text="You have already submitted your final-round entry." />
                  </p>
                )}

                <dl className="registration-reference thank-you-reference">
                  <div className="thank-you-row">
                    <div>
                      <dt><RegistrationText text="Registration ID" /></dt>
                      <dd><code>{confirmation.publicId}</code></dd>
                    </div>
                    <button
                      type="button"
                      className="button secondary thank-you-copy"
                      onClick={() => copyValue("publicId", confirmation.publicId)}
                    >
                      {copied === "publicId" ? "Copied" : "Copy ID"}
                    </button>
                  </div>

                  <div className="thank-you-row">
                    <div>
                      <dt><RegistrationText text="Submission ID" /></dt>
                      <dd><code>{confirmation.submissionId}</code></dd>
                    </div>
                    <button
                      type="button"
                      className="button secondary thank-you-copy"
                      onClick={() => copyValue("submissionId", confirmation.submissionId)}
                    >
                      {copied === "submissionId" ? "Copied" : "Copy ID"}
                    </button>
                  </div>

                  {confirmation.returningCode && (
                    <div className="thank-you-row">
                      <div>
                        <dt><RegistrationText text="Private Returning Code" /></dt>
                        <dd><code style={{ overflowWrap: "anywhere" }}>{confirmation.returningCode}</code></dd>
                      </div>
                      <button
                        type="button"
                        className="button secondary thank-you-copy"
                        onClick={() => copyValue("returningCode", confirmation.returningCode!)}
                      >
                        {copied === "returningCode" ? "Copied" : "Copy Code"}
                      </button>
                    </div>
                  )}
                </dl>

                {confirmation.returningCode && (
                  <div className="thank-you-instructions">
                    <h2>
                      <Bilingual tamil="மறுபதிவுக் குறியீட்டைப் பயன்படுத்தும் முறை">
                        How to use your Private Returning Code
                      </Bilingual>
                    </h2>
                    <p>
                      <Bilingual tamil="எதிர்காலப் போட்டி வாரங்களில் மீண்டும் பதிவு செய்யாமல் புதிய கோலங்களைச் சமர்ப்பிக்க, பதிவுப் பக்கத்தில் உங்கள் வாட்ஸ்அப் எண்ணுடன் இந்தத் தனிப்பட்ட மறுபதிவுக் குறியீட்டைப் பயன்படுத்துங்கள். இதைத் தனிப்பட்டதாக வைத்திருங்கள்.">
                        Save your Registration ID and Private Returning Code. For future entries, visit the registration page, choose &ldquo;Submit Another Kolam&rdquo;, and enter your registered WhatsApp number with this Private Returning Code. Keep it private.
                      </Bilingual>
                    </p>
                  </div>
                )}

                <div className="thank-you-actions">
                  <button type="button" className="button secondary" onClick={downloadConfirmation}>
                    <Bilingual tamil="உறுதிப்படுத்தலைப் பதிவிறக்கவும்">Download confirmation</Bilingual>
                  </button>
                  {(confirmation.remaining ?? 0) > 0 && (
                    <a
                      className="button"
                      href="/registration#registration"
                      onClick={() => clearThankYouConfirmation(window.sessionStorage)}
                    >
                      <Bilingual tamil="மற்றொரு கோலத்தை அனுப்புங்கள்">Submit Another Entry</Bilingual>
                    </a>
                  )}
                  <Link className="button secondary" href="/">
                    <Bilingual tamil="போட்டி முகப்புக்குத் திரும்பவும்">Back to Event Website</Bilingual>
                  </Link>
                </div>
                <AdConsentPreference />
              </section>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
