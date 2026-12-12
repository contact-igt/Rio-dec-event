export const competition = {
  title: "Mangaiyarum",
  titleAccent: "Margaliyum",
  organizer: "RIO Hospital for Women and Children",
  startDate: "December 16, 2026",
  rounds: 3,
  weeklyEntries: 2,
  minimumAge: 18,
  maximumAge: 60,
  site: "https://www.riochildrenshospital.com/",
  scheduleNote: "Detailed weekly schedule will be announced soon.",
  prizeNote: "Prize details will be announced soon.",
  winnerNote: "No results have been published for this week.",
  notice: "Only original handmade Kolams are accepted. AI-generated Kolam images are not permitted.",
};

export const weeks = Array.from({ length: competition.rounds }, (_, index) => `Week ${index + 1}`);
export const campaignName = `${competition.title} ${competition.titleAccent}`;

export type CampaignAsset = { src: string; alt: string };
export type CampaignPhoto = CampaignAsset & { width: number; height: number };
type Prize = { label: string; photo?: CampaignPhoto; description?: string };

export const prizes: readonly Prize[] = [{ label: "First Prize" }, { label: "Second Prize" }, { label: "Third Prize" }];

export const navigation = [
  ["About", "#about"],
  ["How to Participate", "#participate"],
  ["Rules", "#rules"],
  ["Winners", "#winners"],
];

export const registrationFields = {
  fullName: { label: "Full Name", type: "text", required: true },
  relation: { label: "Father's / Husband's Name", type: "text", required: true },
  age: { label: "Age", type: "number", required: true },
  whatsapp: { label: "WhatsApp Number", type: "tel", required: true },
  email: { label: "Email Address", type: "email", required: false },
  locality: { label: "Area / Locality", type: "text", required: true },
  address: { label: "Full Address", type: "text", required: true },
} as const;

export const photoGuidelines = [
  {
    title: "Kolam Photo",
    summary: "Upload a clear photograph of your Kolam.",
    points: ["Show the complete Kolam.", "Use good lighting so the design is clear."],
    example: "Complete Kolam",
  },
  {
    title: "Person with Kolam",
    summary: "Upload a photograph of yourself alongside the same Kolam.",
    points: ["Keep yourself and the same Kolam clearly in the frame.", "Use a wide view so the organizers can verify participation."],
    example: "Participant alongside the same Kolam",
  },
];

export const steps = [
  ["Register", "Complete the registration form with your personal details."],
  ["Create Your Kolam", "Create an original handmade Kolam using your own creativity."],
  ["Upload Your Photographs", "Submit the two required photographs of your Kolam."],
  ["Await the Results", "Judges will shortlist entries each week for combined final judging."],
];

export const rules = [
  `The competition is open to women aged ${competition.minimumAge} to ${competition.maximumAge}, inclusive.`,
  `Each participant may enter up to ${competition.weeklyEntries} Kolams per week, with two clear photographs per entry.`,
  "All Kolams must be original, handmade and creative.",
  "AI-generated Kolam images and other people's Kolams are not accepted.",
  "Choose decorative themes and avoid depictions of sacred figures.",
  "Only one Kolam per participant can be shortlisted each week.",
  "Each participant can win only one final prize.",
  "Social awareness and healthcare-related themes are welcome as optional themes.",
  "The judges' decision will be final.",
  "Collect prizes in person at an approved RIO hospital unit. Prize payments through GPay or NEFT are unavailable.",
];

export const judgingCriteria = [
  ["Creativity & Originality", "Original ideas and creative use of traditional Kolam techniques.", 25, "kolam"],
  ["Precision & Neatness", "Clean lines and careful finishing.", 25, "precision"],
  ["Symmetry & Balance", "Balanced arrangement and consistent patterns.", 20, "balance"],
  ["Overall Visual Appeal", "The overall harmony and impact of the design.", 15, "photo"],
  ["Complexity", "The intricacy of the pattern and the skill needed to create it.", 15, "register"],
] as const;

export const faqs = [
  ["Who can participate in the competition?", "The competition is open to women aged 18 to 60, inclusive."],
  ["How many Kolams can I submit each week?", "Each participant can submit a maximum of two Kolam entries per week."],
  ["How many photographs are required?", "Two photographs are required for each entry: one showing your Kolam and another showing you alongside the same Kolam."],
  ["Can I submit an AI-generated Kolam image?", "No. Only original handmade Kolams are accepted."],
  ["When will the winners be announced?", "Shortlisted entries qualify for combined final judging. Final winners will be announced at the end of the competition."],
  ["How can I collect my prize?", "Prizes must be collected in person at an approved RIO hospital unit. The organizers will provide the final collection instructions."],
];

export const branches = [
  ["Madurai (Main)", "Tuticorin Ring Road, Masthanpatti Rd, opposite Annamalaiar School, Madurai 625020"],
  ["Southwing, Madurai", "41 Madakulam Main Rd, Pasumpon Nagar, Palanganatham 625003"],
  ["Dindigul", "10 Palani Rd, New Agraharam, Govindapuram, Dindigul 624001"],
  ["Thanjavur", "21/3082, 1st St, VOC Nagar, Parisutham Nagar, Thanjavur 613007"],
];

export const instagram = "https://www.instagram.com/riochildrenhospitals";
export const socials = [
  ["Instagram", instagram],
  ["YouTube", "https://youtube.com/@riochildrenshospital"],
] as const;
const competitionPhone = "+91 76390 75222";
const competitionPhoneDigits = competitionPhone.replace(/\D/g, "");

export const hospitalContact = {
  number: competitionPhone,
  phone: `tel:+${competitionPhoneDigits}`,
  whatsapp: `https://wa.me/${competitionPhoneDigits}`,
};

export const legalLinks: { terms?: string; privacy?: string } = {};

export const previousGallery: readonly CampaignAsset[] = [];

export const images = {
  logo: "/images/rio-hospital-logo.png",
  heroArtwork: { src: "/images/margazhi-courtyard.webp", width: 1672, height: 941 },
  faqArtwork: {
    src: "/images/faq-kolam-lamp.webp", width: 1200, height: 800,
    alt: "White Kolam with pink petals on dark courtyard stone beside a lit brass lamp",
  },
  about: {
    src: "/images/drawing-kolam.webp", width: 1200, height: 900,
    alt: "Women on the ground drawing a Kolam in Mylapore",
    title: "Women drawing an intricate Kolam outside the Mylapore Temple", author: "McKay Savage",
    source: "https://commons.wikimedia.org/wiki/File:India_-_Sights_%26_Culture_-_Women_drawing_an_intricate_kolam_outside_the_Mylapore_Temple_(2278407131).jpg",
    license: "CC BY 2.0", licenseUrl: "https://creativecommons.org/licenses/by/2.0/", changes: "Resized and converted to WebP",
  },
  cta: {
    src: "/images/pulli-kolam.webp", width: 1067, height: 800,
    alt: "A white pulli Kolam drawn at a doorway",
    title: "Pulli Kolam", author: "Ramdhaya",
    source: "https://commons.wikimedia.org/wiki/File:Pulli_Kolam.jpg",
    license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/", changes: "Resized and converted to WebP",
  },
};

export const photoExamples: readonly CampaignPhoto[] = [
  { src: "/images/kolam-demonstration.webp", width: 1200, height: 900,
    alt: "A complete white Kolam in a sunlit courtyard" },
  { src: "/images/kolam-with-participant-demonstration.webp", width: 1200, height: 900,
    alt: "A woman in a teal sari standing beside the same completed white Kolam" },
];

export const pendingConfirmations = [
  "Round deadlines and announcement times", "Prize details, photographs and collection ID",
  "Approved sponsor logos", "Chairman-approved theme and creative assets",
  "Previous competition photographs and winners",
  "Dedicated contact number and WhatsApp", "Terms, applicable privacy policy and final language",
  "Social media rules and upload restrictions", "Certificate templates and eligibility", "Returning verification method",
];
