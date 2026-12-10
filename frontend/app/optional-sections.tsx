import Image from "next/image";
import type { CampaignAsset } from "./content";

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

export function SponsorSection() {
  return (
    <section className="band sponsors-section" aria-labelledby="sponsor-heading">
      <div className="shell">
        <h2 id="sponsor-heading">Our Proud Sponsors</h2>
        <div className="sponsor-strip" aria-hidden="true">
          <div className="sponsor-track">
            {[0, 1].map((group) => <div className="sponsor-group" key={group}>
              {Array.from({ length: 8 }, (_, slot) => <span key={slot} />)}
            </div>)}
          </div>
        </div>
      </div>
    </section>
  );
}
