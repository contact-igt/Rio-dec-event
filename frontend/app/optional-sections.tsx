import Image from "next/image";
import type { CampaignAsset, Sponsor } from "./content";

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

export function SponsorSection({ sponsor }: { sponsor?: Sponsor }) {
  if (!sponsor) return null;

  return (
    <section className="band soft" aria-labelledby="sponsor-heading">
      <div className="shell">
        <h2 id="sponsor-heading">Competition Sponsor</h2>
        <Image unoptimized src={sponsor.logo} alt={sponsor.name} width={240} height={120} />
      </div>
    </section>
  );
}
