import Image from "next/image";
import { Header } from "./header";
import { Registration } from "./registration";
import { ParticipantUpdates } from "./participant-updates";
import { RegistrationDraftProvider } from "./registration-draft";
import { WeeklyWinners } from "./weekly-winners";
import { PreviousGallery, SponsorSection } from "./optional-sections";
import {
  approvedSponsor, branches, campaignName, competition, faqs, images, legalLinks, photoExamples, photoGuidelines,
  previousGallery, prizes, rules, socials, steps, weeks, type CampaignPhoto,
} from "./content";

function CampaignImage({ photo, variant = "" }: { photo: CampaignPhoto; variant?: string }) {
  return <Image unoptimized className={`campaign-image ${variant}`} src={photo.src} alt={photo.alt}
    width={photo.width} height={photo.height} />;
}

function RegisterLink() {
  return <a className="button" href="#registration">Register Now</a>;
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="shell footer-grid">
        <div className="footer-identity">
          <a className="footer-logo" href={competition.site}>
            <Image unoptimized src={images.logo} alt={competition.organizer} width={2891} height={1669} />
          </a>
          <p className="footer-campaign">{campaignName}</p>
        </div>
        <div>
          <h2>Competition</h2>
          <ul>
            <li><a href={competition.site}>Official hospital website</a></li>
            <li><a href="#rules">Competition rules</a></li>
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
          <p className="footer-note">Competition enquiry details will be announced soon.</p>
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

export default function Home() {
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div id="top" />
      <Header />
      <RegistrationDraftProvider>
        <main id="main-content">
          {process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO === "true" && (
            <p className="shell">Client demo only. Use fictional details and non-sensitive sample photos. Official competition registration is closed.</p>
          )}
          <section className="hero" aria-labelledby="hero-heading">
            <div className="shell hero-grid">
              <div className="hero-story">
                <p className="eyebrow">Presented by {competition.organizer}</p>
                <h1 id="hero-heading">{competition.title} <span>{competition.year}</span></h1>
                <p className="hero-tagline">Celebrate Tradition. Showcase Your Creativity.</p>
                <p className="hero-description">Celebrate the beautiful tradition of Margazhi through your creativity and handmade Kolam designs. Join RIO Children&apos;s Hospital&apos;s three-week Kolam competition and stand a chance to become one of our weekly winners.</p>
                <dl className="highlights">
                  <div><dt>Competition starts</dt><dd>{competition.startDate}</dd></div>
                  <div><dt>Competition rounds</dt><dd>{competition.rounds} weeks</dd></div>
                  <div><dt>Weekly entry limit</dt><dd>{competition.weeklyEntries} Kolams</dd></div>
                  <div><dt>Weekly winners</dt><dd>Results posted here</dd></div>
                </dl>
                <RegisterLink />
              </div>
              <div className="hero-art" aria-hidden="true">
                <Image unoptimized src={images.heroArtwork.src} width={images.heroArtwork.width} height={images.heroArtwork.height} alt="" preload />
              </div>
            </div>
          </section>

          <div className="band">
            <div className="shell about-grid">
              <section className="about-story" id="about" aria-labelledby="about-heading">
                <figure className="about-photo"><CampaignImage photo={images.about} /></figure>
                <div className="prose">
                  <p className="eyebrow">About the Competition</p>
                  <h2 id="about-heading">Celebrating the Art of Margazhi</h2>
                  <p>Margazhi is a season that celebrates tradition, creativity and the beautiful art of Kolam. RIO Children&apos;s Hospital invites women to showcase their artistic talent through original handmade Kolam designs.</p>
                  <p>Through this three-week competition, participants can share their creativity and receive recognition for their artistic work.</p>
                </div>
              </section>
              <section className="eligibility" aria-labelledby="eligibility-heading">
                <h2 id="eligibility-heading">Who Can Participate?</h2>
                <ul className="detail-list">
                  <li>Open to women aged {competition.minimumAge} to {competition.maximumAge}, inclusive.</li>
                  <li>Enter up to {competition.weeklyEntries} Kolams per participant each week.</li>
                  <li>Make each Kolam by hand using your own original design.</li>
                  <li>Include two clear photographs with each entry.</li>
                </ul>
              </section>
            </div>
          </div>

          <section className="band participation-band" id="participate" aria-labelledby="steps-heading">
            <div className="shell">
              <div className="section-heading">
                <h2 id="steps-heading">Four Simple Steps to Participate</h2>
                <RegisterLink />
              </div>
              <ol className="steps">
                {steps.map(([title, body], index) => (
                  <li key={title}><span aria-hidden="true">{index + 1}</span><div><h3>{title}</h3><p>{body}</p></div></li>
                ))}
              </ol>
            </div>
          </section>

          <div className="band">
            <div className="shell paired-grid">
              <section aria-labelledby="photos-heading" className="guide-section">
                <h2 id="photos-heading">Two Photographs. One Valid Entry.</h2>
                <div className="photo-guide">
                  {photoGuidelines.map((guide, index) => (
                    <article key={guide.title}>
                      <h3>Photograph {index + 1} · {guide.title}</h3>
                      {photoExamples[index] ? (
                        <CampaignImage photo={photoExamples[index]} variant="example-image" />
                      ) : (
                        <div className="example-space">
                          <p>{guide.example}</p><span>Example photograph coming soon</span>
                        </div>
                      )}
                      <ul className="detail-list">{guide.points.map((point) => <li key={point}>{point}</li>)}</ul>
                    </article>
                  ))}
                </div>
                <p className="notice">{competition.notice}</p>
              </section>
              <section id="rules" aria-labelledby="rules-heading" className="rules-section">
                <h2 id="rules-heading">Competition Rules &amp; Guidelines</h2>
                <ul className="detail-list">{rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
                <p>Detailed terms and prize collection instructions will be shared once available.</p>
              </section>
            </div>
          </div>

          <section className="band schedule-band" aria-labelledby="schedule-heading">
            <div className="shell schedule-grid">
              <div>
                <h2 id="schedule-heading">Three Weeks of Creativity</h2>
                <p>Participate every week and stand a chance to be recognized for your creativity.</p>
              </div>
              <div>
                <ol className="schedule">{weeks.map((week) => <li key={week}>{week}</li>)}</ol>
                <p>Starts {competition.startDate}. Weekly results will be published after review. Prize distribution is planned for Saturdays.</p>
              </div>
              <p className="schedule-note">{competition.scheduleNote}</p>
            </div>
          </section>

          <div className="band results-band">
            <div className="shell paired-grid">
              <section className="prize-section" aria-labelledby="prizes-heading">
                <h2 id="prizes-heading">Your Creativity Deserves Recognition</h2>
                <p>Weekly winners will receive recognition. Prize details will be shared once confirmed.</p>
                <ol className="prizes">
                  {prizes.map(({ label, photo, description }) => (
                    <li key={label}>
                      {photo && <CampaignImage photo={photo} variant="prize-image" />}
                      <h3>{label}</h3>
                      <p>{description ?? competition.prizeNote}</p>
                    </li>
                  ))}
                </ol>
              </section>
              <WeeklyWinners />
            </div>
          </div>

          <PreviousGallery photos={previousGallery} />
          <SponsorSection sponsor={approvedSponsor} />

          <section className="band faq-band" aria-labelledby="faq-heading">
            <div className="shell faq-grid">
              <h2 id="faq-heading">Frequently Asked Questions</h2>
              <div className="faq-list">
                {faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
              </div>
            </div>
          </section>

          <section className="band closing-band" aria-labelledby="cta-heading">
            <div className="shell registration-grid closing-grid">
              <div className="closing-story prose">
                <h2 id="cta-heading">Let Your Creativity Shine This Margazhi</h2>
                <p>Celebrate tradition, share your talent and become part of the RIO {campaignName}.</p>
                <figure className="cta-photo"><CampaignImage photo={images.cta} /></figure>
              </div>
              <div><Registration id="registration" /><ParticipantUpdates /></div>
            </div>
          </section>
        </main>
      </RegistrationDraftProvider>
      <Footer />
    </>
  );
}
