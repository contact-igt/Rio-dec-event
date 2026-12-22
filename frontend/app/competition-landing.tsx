"use client";

import Image from "next/image";
import { ClarityConsent } from "./clarity-consent";
import { AdConsentPreference } from "./meta-pixel";
import { usePublicCompetition } from "./public-competition";
import { Header } from "./header";
import { Registration } from "./registration";
import { Bilingual, RegistrationText } from "./registration-copy";
import { RegistrationDraftProvider } from "./registration-draft";
import { WeeklyWinners } from "./weekly-winners";
import { PreviousGallery, SponsorSection } from "./optional-sections";
import { FloatingContact } from "./floating-contact";
import { CompetitionRules } from "./competition-rules";
import {
  branches, campaignName, competition, faqs, hospitalContact, images, judgingCriteria, legacyJudgingCriteria, legalLinks, photoExamples, photoGuidelines,
  previousGallery, prizePosition, rio2026, seasonTwoPrizes, socials, steps, type CampaignPhoto,
} from "./content";

function CampaignImage({ photo, variant = "" }: { photo: CampaignPhoto; variant?: string }) {
  return <picture>
    {photo.mobileSrc && <source media="(max-width: 640px)" srcSet={photo.mobileSrc} />}
    <Image unoptimized className={`campaign-image ${variant}`} src={photo.src} alt={photo.alt}
      width={photo.width} height={photo.height} />
  </picture>;
}

function prizeReward(title?: string | null, details?: string | null) {
  if (!details) return;
  const match = /^(cash(?: prize)?|voucher|gift|hamper)\s*:\s*(.+)$/i.exec(details);
  const type = match?.[1].toLowerCase();
  const value = match?.[2] ?? details;
  const cash = type?.startsWith("cash") || (!type && /^cash(?: prize)?$/i.test(title?.trim() ?? ""));
  const amount = /^(?:₹\s*|INR\s*)?([\d,]+(?:\.\d{1,2})?)$/i.exec(value.trim());
  if (cash && amount) {
    const number = Number(amount[1].replaceAll(",",""));
    if (Number.isFinite(number)) return { label:"Cash Prize", value:new Intl.NumberFormat("en-IN",{
      style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2,
    }).format(number) };
  }
  if (cash) return { label:"Cash Prize",value };
  if (type) return { label:type[0].toUpperCase()+type.slice(1),value };
  return { label:amount ? "Reward value" : "Reward",value };
}

function RegisterLink({ href }: { href: string }) {
  return <a className="button registration-cta" href={href} rel="noreferrer">Register Now</a>;
}

const iconPaths = {
  calendar: "M8 3v4m8-4v4M4 9h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Zm3 8h2m4 0h2m-8 4h2m4 0h2",
  duration: "M6 3h12M6 21h12M7 3v3c0 3 2 4 5 6-3 2-5 3-5 6v3m10-18v3c0 3-2 4-5 6 3 2 5 3 5 6v3",
  photo: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5m-5-9h.01",
  prize: "M8 4h8v6a4 4 0 0 1-8 0Zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8",
  register: "M13 4H5v16h14v-6M8 8h4m-4 4h2m-2 4h2m3 0 2-.5 6-6-2-2-6 6z",
  kolam: "M12 12C2 10 6 3 12 12c2-10 9-6 0 0 10 2 6 9 0 0-2 10-9 6 0 0Z",
  upload: "M7 17H6a4 4 0 0 1-.7-7.94 6 6 0 0 1 11.5-1.5A5 5 0 0 1 18 17h-1m-5 4V11m-3 3 3-3 3 3",
  person: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9v-2a7 5 0 0 1 14 0v2Z",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-11v6m0-10h.01",
  checklist: "M8 5H5v16h14V5h-3M8 3h8v5H8zM8 14l3 3 5-6",
  precision: "M4 16 16 4l4 4L8 20zM11 10l2 2m1-5 2 2m-8 4 2 2",
  balance: "M12 4v16m-5 0h10M5 8h14M5 8l-3 7h6zm14 0-3 7h6z",
};

function LandingIcon({ name }: { name: keyof typeof iconPaths }) {
  return <svg className="landing-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={iconPaths[name]} />
  </svg>;
}

const eligibilityArtwork = {
  person: <>
    <path fill="#493b79" d="M6 8a6 6 0 0 1 12 0v5H6z" />
    <path fill="#bb6094" d="M3 22v-3a7 7 0 0 1 7-6h4a7 7 0 0 1 7 6v3z" />
    <path fill="#f4bd92" d="M8 8c2 0 4-1 6-3 0 1 1 2 2 3v2a4 4 0 0 1-8 0z" />
    <path fill="#f7d8ad" d="m10 13 2 2 2-2 1 1-3 4-3-4z" />
  </>,
  week: <>
    <rect x="3" y="4" width="18" height="17" rx="3" fill="#ddd3f4" />
    <path fill="#6250a2" d="M3 9V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2z" />
    <path stroke="#55438d" strokeWidth="1.6" strokeLinecap="round" d="M8 2v4m8-4v4" />
    <path fill="#b76591" d="M7 12h4v3H7zm6 0h4v3h-4z" />
    <path fill="#5d806c" d="M7 16h4v3H7zm6 0h4v3h-4z" />
  </>,
  kolam: <>
    <path fill="#699a83" d="M5 5c5-1 6 2 7 7C7 11 4 10 5 5zm14 0c1 5-2 6-7 7 1-5 2-8 7-7zm0 14c-5 1-6-2-7-7 5 1 8 2 7 7zM5 19c-1-5 2-6 7-7-1 5-2 8-7 7z" />
    <path fill="#b76591" d="M12 2c5 3 5 7 0 10-5-3-5-7 0-10zm10 10c-3 5-7 5-10 0 3-5 7-5 10 0zM12 22c-5-3-5-7 0-10 5 3 5 7 0 10zM2 12c3-5 7-5 10 0-3 5-7 5-10 0z" />
    <circle cx="12" cy="12" r="2.7" fill="#f4c676" stroke="#fff6e3" />
  </>,
  photos: <>
    <rect x="7" y="2" width="15" height="16" rx="2.5" fill="#b491d1" />
    <rect x="2" y="6" width="17" height="16" rx="2.5" fill="#5d52a0" />
    <rect x="4" y="8" width="13" height="12" rx="1.4" fill="#dbe9ed" />
    <circle cx="13.5" cy="11.5" r="1.5" fill="#bc6c91" />
    <path fill="#5d8c76" d="m4 17 4.5-4.5 3.5 3.2 2-2 3 3.1V20H4z" />
  </>,
};

function EligibilityIcon({ name }: { name: keyof typeof eligibilityArtwork }) {
  return <svg className="eligibility-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{eligibilityArtwork[name]}</svg>;
}

const stepArtwork = ["register", "kolam", "upload", "results"] as const;
const aboutKolam = { src: "/images/kolam-about.webp", mobileSrc: "/images/kolam-about-800.webp", alt: "Pink and green floral Kolam with a lamp design at the centre", width: 1199, height: 1096 };
const scheduleKolam = { src: "/images/kolam-schedule.webp", alt: "", width: 960, height: 960 };

function Lotus() {
  return <svg viewBox="0 0 32 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M16 20C9 17 5 13 3 6c6 0 10 4 13 9 3-5 7-9 13-9-2 7-6 11-13 14Zm0 0C12 14 12 8 16 3c4 5 4 11 0 17Z" />
  </svg>;
}

function Footer({ name, publicOnly }: { name: string; publicOnly: boolean }) {
  return (
    <footer className="site-footer">
      <div className="shell footer-grid">
        <div className="footer-identity">
          <a className="footer-logo" href={competition.site}>
            <Image unoptimized src={images.displayLogo} alt={competition.organizer} width={2891} height={1669} />
          </a>
          <p className="footer-campaign">{name}</p>
        </div>
        <div>
          <h2>Competition</h2>
          <ul>
            <li><a href={competition.site}>Official hospital website</a></li>
            <li><a href="#rules">Competition rules</a></li>
            <li><a href={publicOnly ? "#analytics-privacy" : "/#analytics-privacy"} rel="noreferrer">Privacy settings</a></li>
            <li><AdConsentPreference /></li>
            {legalLinks.terms && <li><a href={legalLinks.terms}>Terms and conditions</a></li>}
            {legalLinks.privacy && <li><a href={legalLinks.privacy}>Privacy policy</a></li>}
            {socials.map(([label, url]) => <li key={label}><a href={url}>{label}</a></li>)}
          </ul>
        </div>
        <div>
          <h2>Hospital units</h2>
          <ul className="branch-list">
            {branches.map(([name, address]) => <li key={name}><strong>{name}</strong><span>{address}</span></li>)}
          </ul>
          <p className="footer-note" id={publicOnly ? undefined : "competition-contact"}>{publicOnly
            ? <a href="/registration#competition-contact" rel="noreferrer">Competition enquiries</a>
            : <>Competition enquiries <a href={hospitalContact.phone}>{hospitalContact.number}</a></>}</p>
        </div>
        <div className="footer-bottom">
          <span>{competition.organizer}</span>
          <details>
            <summary>Photography credits</summary>
            <ul>
              {[images.about, images.cta].map((photo) => (
                <li key={photo.src}><a href={photo.source}>{photo.title}</a> by {photo.author} · <a href={photo.licenseUrl}>{photo.license}</a> · {photo.changes}. Shown for illustration.</li>
              ))}
              <li>AI-generated decorative courtyard artwork.</li>
            </ul>
          </details>
        </div>
      </div>
    </footer>
  );
}

const calendarDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const dateOptions = { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" } as const;
const publicDate = new Intl.DateTimeFormat("en-GB", dateOptions);
const tamilDate = new Intl.DateTimeFormat("ta-IN", dateOptions);

function dateRange(opens: string, closes: string, exclusiveClose = false, format = publicDate) {
  const end = new Date(closes);
  // The public calendar describes eligible days. A midnight cutoff belongs to the next day.
  if (exclusiveClose && closes.includes("T") && (+end + 330 * 60_000) % 86_400_000 === 0) end.setTime(+end - 1);
  return format.formatRange(new Date(opens), end).replace(/\s*–\s*/g, " – ");
}

export function CompetitionLanding({ publicOnly = false }: { publicOnly?: boolean }) {
  // The recording document must neither fetch participant results nor mount participant workflows.
  const { state,loading,failed,retry } = usePublicCompetition(!publicOnly);
  const registrationHref = publicOnly ? "/registration#registration" : "#registration";
  const hosted = process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO === "true";
  const official = process.env.NEXT_PUBLIC_RIO_OFFICIAL_SITE === "true" || state?.reusable===true && state.demo===false;
  const owned = official || state?.reusable === true || hosted && (loading || failed);
  const active = state?.reusable && state.active;
  const displayState = official ? undefined : state;
  const displayActive = displayState?.reusable && displayState.active;
  const revised = !displayActive || displayState.revised === true;
  const currentEvent = !displayActive || revised && !displayState.demo && Boolean(displayState.startsAt && calendarDay.format(new Date(displayState.startsAt)) === rio2026.startsOn);
  const generalRounds = displayActive ? displayState.weeks.map(({ week, opensAt, closesAt, publishAfter }) => {
    const approvedRound = currentEvent ? rio2026.rounds[week - 1] : undefined;
    return { week, opens: opensAt ?? approvedRound?.opensOn, closes: closesAt ?? approvedRound?.closesOn,
      shortlist: publishAfter ?? approvedRound?.shortlistOn };
  }) : rio2026.rounds.map((round, index) => ({
    week: index + 1, opens: round.opensOn, closes: round.closesOn, shortlist: round.shortlistOn,
  }));
  const period = displayActive && displayState.startsAt && displayState.endsAt ? dateRange(displayState.startsAt, displayState.endsAt)
    : currentEvent ? dateRange(rio2026.startsOn, rio2026.endsOn) : "Check the competition schedule";
  const generalLabel = `${generalRounds.length} General ${generalRounds.length === 1 ? "Round" : "Rounds"}`;
  const roundSummary = revised ? `${generalLabel} + 1 Final Round` : generalLabel;
  const finalOpens = displayState?.finalOpensAt ?? (currentEvent ? rio2026.finalOpensOn : undefined);
  const finalCloses = displayState?.finalClosesAt ?? (currentEvent ? rio2026.finalClosesOn : undefined);
  const shortlistDate = (displayState?.finalShortlistSelectAt ?? displayState?.finalShortlistAt) ?? (currentEvent ? rio2026.finalistsOn : undefined);
  const announcementDate = displayState?.resultsAt ?? (currentEvent ? rio2026.winnersOn : undefined);
  const finalLimit = displayState?.finalShortlistLimit ?? (currentEvent ? 10 : undefined);
  const generalLimits = displayActive ? new Set(displayState.weeks.flatMap(({ limit }) => limit === undefined ? [] : [limit])) : new Set([rio2026.shortlistLimit]);
  const generalLimit = generalLimits.size === 1 ? [...generalLimits][0] : undefined;
  const officialPrizes = currentEvent && !displayState?.demo;
  const displayedPrizes = !displayState?.active ? (officialPrizes ? seasonTwoPrizes : []) : displayState.prizeSettings ?? (displayState.prizes ?? []).map((details, index) => ({
    position: index + 1, title: undefined, details,
  }));
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div id="top" />
      <Header publicOnly={publicOnly} />
      <RegistrationDraftProvider key={owned ? `${state?.id ?? ""}:${state?.activeRound ?? ""}` : "standard"}>
        <main id="main-content" className="landing">
          {hosted && state?.demo && !official && (
            <p className="shell demo-notice">Client demo only. Use fictional details and non-sensitive sample photos. Official competition registration is closed.</p>
          )}
          <section className="hero" aria-labelledby="hero-heading">
            <div className="hero-wave" aria-hidden="true" />
            <div className="shell hero-grid">
              <div className="hero-story">
                <h1 id="hero-heading" lang={currentEvent ? "ta" : undefined}>{currentEvent ? rio2026.tamilTitle : displayState?.name ?? rio2026.tamilTitle}</h1>
                <p className="eyebrow hero-presenter">Presented by {competition.organizer}</p>
                <p className="hero-tagline">Celebrate Tradition. Showcase Your Creativity.</p>
                <p className="hero-description">Celebrate Margazhi with your original handmade Kolam. {revised ? "Enter for a chance to qualify for the exclusive final round." : "Enter for a chance to be shortlisted for final judging."}</p>
                <div className="hero-art" aria-hidden="true">
                  <picture>
                    <source media="(max-width: 640px)" srcSet={images.heroArtwork.mobileSrc} />
                    <Image unoptimized src={images.heroArtwork.src} width={images.heroArtwork.width} height={images.heroArtwork.height} alt="" loading="eager" fetchPriority="high" />
                  </picture>
                </div>
                <div className="hero-participation">
                  <dl className="highlights">
                    <div><dt><LandingIcon name="calendar" />Competition Period</dt><dd>{official ? <Bilingual tamil={dateRange(rio2026.startsOn, rio2026.endsOn, false, tamilDate)}>{period}</Bilingual> : period}</dd></div>
                    <div><dt><LandingIcon name="duration" />Competition Rounds</dt><dd>{roundSummary}</dd></div>
                  </dl>
                  {currentEvent ? (
                    <div className="hero-daily">
                      <LandingIcon name="calendar" />
                      <div>
                        <h2>Register Once. Participate Daily.</h2>
                        <p><Bilingual tamil="பொதுச் சுற்றுகளில் உங்கள் பதிவு எண்ணைப் பயன்படுத்தி தினமும் கோலம் சமர்ப்பிக்கலாம்.">Submit daily using your Registration ID during the general rounds.</Bilingual></p>
                      </div>
                    </div>
                  ) : (
                    <div className="hero-daily">
                      <LandingIcon name="prize" />
                      <dl><dt>Weekly Shortlist</dt><dd>{generalLimit ? `${generalLimit} Participants` : "By general round"}</dd></dl>
                    </div>
                  )}
                  <RegisterLink href={registrationHref} />
                </div>
              </div>
            </div>
          </section>

          <SponsorSection sponsors={displayState?.active ? displayState.sponsors ?? [] : []} />

          <div className="band">
            <div className="shell about-grid">
              <section className="about-story" id="about" aria-labelledby="about-heading">
                <div className="prose">
                  <p className="eyebrow">About the Competition</p>
                  <h2 id="about-heading">Celebrating the Art of Margazhi</h2>
                  <p>Margazhi is a season that celebrates tradition, creativity and the beautiful art of Kolam. {competition.organizer} invites women to showcase their artistic talent through original handmade Kolam designs.</p>
                  <p>Through this competition, participants can share their creativity and receive recognition for their artistic work.</p>
                </div>
                <figure className="about-photo"><CampaignImage photo={aboutKolam} /></figure>
              </section>
              <section className="eligibility" aria-labelledby="eligibility-heading">
                <h2 id="eligibility-heading">Who Can Participate?</h2>
                <ul className="eligibility-cards" role="list">
                  <li><EligibilityIcon name="person" /><p><Bilingual tamil={`${competition.minimumAge} முதல் ${competition.maximumAge} வயது வரையிலான பெண்கள் பங்கேற்கலாம்.`}>Open to women aged {competition.minimumAge} to {competition.maximumAge}, inclusive.</Bilingual></p></li>
                  <li><EligibilityIcon name="week" /><p><Bilingual tamil="தமிழ்நாடு முழுவதும் தகுதியுள்ள பெண்கள் இப்போட்டியில் பங்கேற்கலாம்.">Eligible women from anywhere in Tamil Nadu can participate.</Bilingual></p></li>
                  <li><EligibilityIcon name="kolam" /><p><Bilingual tamil="உங்கள் சொந்த வடிவமைப்பில் கோலத்தைக் கையால் வரையுங்கள்.">Make each Kolam by hand using your own original design.</Bilingual></p></li>
                </ul>
              </section>
            </div>
          </div>

          <section className="band participation-band" id="participate" aria-labelledby="steps-heading">
            <div className="shell section-heading">
              <h2 id="steps-heading">Four Simple Steps to Participate</h2>
              <ol className="steps">
                {steps.map(([title, body], index) => (
                  <li key={title}>
                    <Image unoptimized className="step-artwork" src={`/images/step-${stepArtwork[index]}.webp`} alt="" width={240} height={240} />
                    <div><h3>{title}</h3><p>{!revised && index === 2 ? "Use your registered identity to enter up to twice per week. Include your Kolam alone and a photo of you with it."
                      : !revised && index === 3 ? "Judges shortlist eligible weekly entries for final judging." : body}</p></div>
                  </li>
                ))}
              </ol>
              <RegisterLink href={registrationHref} />
            </div>
          </section>

          <section className="band guide-section" aria-labelledby="photos-heading">
            <div className="shell">
                <h2 id="photos-heading">Two Photographs. One Valid Entry.</h2>
                <div className="photo-guide">
                  {photoGuidelines.map((guide, index) => (
                    <article key={guide.title}>
                      <h3>{guide.title}</h3>
                      <div className="photo-example">
                        <figure>
                          <div className="example-frame">
                            <CampaignImage photo={photoExamples[index]} />
                          </div>
                          <figcaption>Demonstration example</figcaption>
                        </figure>
                        <ul className="detail-list">{guide.points.map((point) => <li key={point}>{point}</li>)}</ul>
                      </div>
                    </article>
                  ))}
                </div>
                <p className="notice">{competition.notice}</p>
            </div>
          </section>

          <section className="band schedule-band" aria-labelledby="schedule-heading">
            <div className="shell">
              <div className="schedule-section">
                <div className="schedule-heading">
                  <div className="schedule-ornament"><Lotus /></div>
                  <h2 id="schedule-heading">Competition Schedule</h2>
                  <p>{revised ? "Take part in the general rounds. Published shortlisted participants can enter the final round." : "Take part in the configured rounds and check published results."}</p>
                </div>
                <div className="schedule-grid">
                  <ol className="schedule event-rounds">
                    {generalRounds.map(({ week, opens, closes, shortlist }) => <li key={week}>
                      <LandingIcon name="calendar" />
                      <span>Round {week} — General Competition</span>
                      {opens && closes && <small>{official ? <Bilingual tamil={dateRange(opens, closes, revised, tamilDate)}>{dateRange(opens, closes, revised)}</Bilingual> : dateRange(opens, closes, revised)}</small>}
                      {shortlist && <small>Shortlist: {publicDate.format(new Date(shortlist))}</small>}
                    </li>)}
                    {finalOpens && finalCloses && <li className="event-final">
                      <LandingIcon name="calendar" />
                      <span>Final Round — Shortlisted Participants Only</span>
                      <small>{official ? <Bilingual tamil={dateRange(finalOpens, finalCloses, revised, tamilDate)}>{dateRange(finalOpens, finalCloses, revised)}</Bilingual> : dateRange(finalOpens, finalCloses, revised)}</small>
                    </li>}
                  </ol>
                  <div className="schedule-photo"><CampaignImage photo={scheduleKolam} /></div>
                  <div className="schedule-information">
                    <div className="schedule-date">
                      <LandingIcon name="calendar" />
                      {shortlistDate && announcementDate ? <>
                        <strong>{finalLimit ? `Final Top ${finalLimit} Selection` : "Final Shortlist"}</strong>
                        <span>{publicDate.format(new Date(shortlistDate))}</span>
                        <strong>Final Winners Announcement</strong>
                        <span>{official ? <Bilingual tamil={tamilDate.format(new Date(announcementDate))}>{publicDate.format(new Date(announcementDate))}</Bilingual> : publicDate.format(new Date(announcementDate))}</span>
                      </> : <strong>{period}</strong>}
                    </div>
                    <ul className="rules-list schedule-points" role="list">
                      {revised && generalLimit && <li>Up to {generalLimit} unique participants are shortlisted per general round, subject to eligible entries. A participant may qualify in more than one round.</li>}
                      {revised ? <>
                        <li>Published shortlisted participants qualify for the final round.</li>
                        <li>Finalists must submit new Kolams. Final judging uses these new entries.</li>
                        {!displayActive && <li><RegistrationText text="Each shortlisted participant can submit only one Kolam entry during the entire final round." /></li>}
                        {finalLimit && <li>Up to {finalLimit} finalists are selected, followed by up to {displayState?.winnerCount ?? 3} final prize winners.</li>}
                      </> : <li>Published shortlisted entries advance to final judging.</li>}
                      {displayActive && displayState.giftHamper && <li>{displayState.giftHamper}</li>}
                    </ul>
                    <p className="schedule-note"><LandingIcon name="info" />{publicOnly ? "Check current submission availability on the registration page." : owned ? active && state?.registrationOpen ? "Submissions are open." : state?.finalSubmissionOpen ? "Final submissions are open to published shortlisted participants." :
                      state?.status==="PAUSED" ? "Submissions are temporarily paused." : state?.status==="ENDED" ? "Submissions have ended." :
                        "Submissions are currently closed." : "See the official competition schedule above."}</p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className="band rules-and-judging">
            <div className="shell competition-panels">
              <CompetitionRules key={String(revised)} revised={revised} headingIcon={<LandingIcon name="checklist" />} />
              <section className="competition-panel judging-section" aria-labelledby="judging-heading">
                <div className="competition-panel-heading"><LandingIcon name="prize" />
                  <div>
                    <h2 id="judging-heading"><Bilingual tamil="மதிப்பீட்டு அளவுகோல்கள்">Judging Criteria</Bilingual></h2>
                    <p className="rules-note"><Bilingual tamil="ஒவ்வொரு பிரிவுக்கும் 10 மதிப்பெண்கள்.">Each criterion is scored out of 10.</Bilingual></p>
                  </div>
                </div>
                <ul className="criterion-list" role="list">
                  {(revised ? judgingCriteria : legacyJudgingCriteria).map(({ label, tamilLabel, description, tamilDescription, weight, icon }) => <li key={label}>
                    <span className="criterion-icon"><LandingIcon name={icon} /></span>
                    <div>
                      <h3><Bilingual tamil={tamilLabel}>{label}</Bilingual></h3>
                      <p><Bilingual tamil={tamilDescription}>{description}</Bilingual></p>
                    </div>
                    <span className="criterion-weight" aria-label={`${weight}% weight`}>{weight}%</span>
                  </li>)}
                </ul>
              </section>
            </div>
          </div>

          <section className="band prize-section" aria-labelledby="prizes-heading">
            <div className="shell">
                <h2 id="prizes-heading">Your Creativity Deserves Recognition</h2>
                <p>Celebrate your talent and win exciting prizes.</p>
                {displayedPrizes.length > 0 && <ol className="prizes">
                  {displayedPrizes.map(({ position, title, details }) => {
                    const artwork = officialPrizes && seasonTwoPrizes.find((prize) => prize.position === position && prize.title === title);
                    const tamil = artwork && details === artwork.details ? details : undefined;
                    const reward = tamil ? undefined : prizeReward(title,details);
                    return <li key={position} value={position}>
                      <span className="prize-medal" aria-hidden="true">{position}</span>
                      <h3>{prizePosition(position)}</h3>
                      {artwork && <Image unoptimized className="prize-artwork" src={`/images/prizes/${artwork.artwork}.webp`}
                        alt="" width={168} height={112} />}
                      {title && title !== prizePosition(position) && <p><strong>{title}</strong></p>}
                      {tamil && <p lang="ta">{tamil}</p>}
                      {reward && <p><strong>{reward.label}</strong><br />{reward.value}</p>}
                    </li>;
                  })}
                </ol>}
            </div>
          </section>

          <div className="band winners-band">
            <div className="shell">
              {publicOnly ? <section aria-labelledby="winners-heading">
                <h2 id="winners-heading">Winners</h2>
                <a className="button" href="/registration#winners" rel="noreferrer">View published results and Participant Updates</a>
              </section> : <WeeklyWinners key={state?.id ?? "legacy"} workflow={state ?? (official ? { reusable:true,active:false,prizes:[],weeks:[],winners:[] } : undefined)} loading={loading} failed={failed} retry={retry} />}
            </div>
          </div>

          {!publicOnly && <PreviousGallery photos={previousGallery} />}

          <section className="band faq-band" aria-labelledby="faq-heading">
            <div className="shell faq-grid">
              <h2 id="faq-heading">Frequently Asked Questions</h2>
              <figure className="faq-photo"><CampaignImage photo={images.faqArtwork} /></figure>
              <div className="faq-list">
                {faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>
                  {!revised && question === "How many Kolams can I submit?"
                    ? "You may submit up to two Kolams per week. Use your registered WhatsApp number and private returning code to enter again."
                    : answer}
                </p></details>)}
              </div>
            </div>
          </section>

          {publicOnly ? <>
            <section className="band closing-band" aria-labelledby="cta-heading">
              <div className="shell prose">
                <h2 id="cta-heading">Let Your Creativity Shine This Margazhi</h2>
                <RegisterLink href={registrationHref} />
              </div>
            </section>
            <ClarityConsent />
          </> : (
          <section className="band closing-band" aria-labelledby="cta-heading">
            <div className="shell">
              <Registration id="registration" official={official} revised={state?.revised} finalOpen={state?.finalSubmissionOpen} competitionOpen={owned ? Boolean(active && state?.registrationOpen) : undefined}>
                <div className="prose">
                  <h2 id="cta-heading">Let Your Creativity Shine This Margazhi</h2>
                  <p>Celebrate tradition, share your talent and take part in {campaignName}.</p>
                  <ul className="closing-highlights" role="list">
                    <li><LandingIcon name="person" />Women aged {competition.minimumAge} to {competition.maximumAge}, inclusive</li>
                    <li><LandingIcon name="photo" />{revised ? "One Kolam entry per day" : "Up to two entries per week"}</li>
                    <li><LandingIcon name="calendar" />{roundSummary}</li>
                    <li><LandingIcon name="prize" />General-round shortlists qualify for the final</li>
                  </ul>
                </div>
              </Registration>
            </div>
          </section>
          )}
        </main>
      </RegistrationDraftProvider>
      <Footer name={campaignName} publicOnly={publicOnly} />
      {!publicOnly && <FloatingContact />}
    </>
  );
}
