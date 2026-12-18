import Image from "next/image";
import { defaultSponsors, type CampaignAsset } from "./content";
import { SponsorCards } from "./sponsor-cards";
import type { Sponsor } from "./public-competition";

export function PreviousGallery({ photos }: { photos: readonly CampaignAsset[] }) {
  if (!photos.length) return null;

  return (
    <section className="band" aria-labelledby="previous-heading">
      <div className="shell">
        <h2 id="previous-heading">Celebrating Creativity from Our Previous Competition</h2>
        <p>Participants came together to celebrate the tradition of Margazhi through their beautiful Kolam designs.</p>
        <div className="winner-grid">
          {photos.map((photo) => <Image key={photo.src} unoptimized src={photo.src} alt={photo.alt} width={420} height={300} />)}
        </div>
      </div>
    </section>
  );
}

export function SponsorSection({ sponsors }: { sponsors: Sponsor[] }) {
  const cards = sponsors.length
    ? sponsors.map(({ name, logo, link }) => ({ name, logos: [logo], link }))
    : defaultSponsors;
  return (
    <section className="band sponsors-section" aria-labelledby="sponsor-heading">
      <div className="shell">
        <h2 id="sponsor-heading">Associate Partners</h2>
        <SponsorCards key={JSON.stringify(cards)} sponsors={cards} alwaysScroll={!sponsors.length} />
      </div>
    </section>
  );
}
