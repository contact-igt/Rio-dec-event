export const competition = {
  title: "Margazhi Kolam Competition",
  year: 2026,
  organizer: "RIO Children's Hospital",
  startDate: "December 16, 2026",
  rounds: 3,
  weeklyEntries: 2,
  minimumAge: 18,
  maximumAge: 60,
  site: "https://www.riochildrenshospital.com/",
  scheduleNote: "Detailed weekly schedule will be announced soon.",
  prizeNote: "Prize details will be announced soon.",
  winnerNote: "Our weekly winners will be announced here. Stay tuned!",
  notice: "Only original handmade Kolams are accepted. AI-generated Kolam images are not permitted.",
};

export const weeks = Array.from({ length: competition.rounds }, (_, index) => `Week ${index + 1}`);
export const campaignName = `${competition.title} ${competition.year}`;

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
    title: "Your Kolam",
    summary: "Upload a clear photograph of your Kolam with your name written below it.",
    points: ["Show the complete Kolam and the name below it.", "Use good lighting so the design and name are clear."],
    example: "Complete Kolam with the name visible below",
  },
  {
    title: "You with Your Kolam",
    summary: "Upload a photograph of yourself alongside the same Kolam.",
    points: ["Keep yourself and the same Kolam clearly in the frame.", "Use a wide view so the organizers can verify participation."],
    example: "Participant alongside the same Kolam",
  },
];

export const steps = [
  ["Register", "Complete the registration form with your personal details."],
  ["Create Your Kolam", "Create an original handmade Kolam using your own creativity."],
  ["Upload Your Photographs", "Submit the two required photographs of your Kolam."],
  ["Await the Results", "The judges will review the weekly entries and select the winners."],
];

export const rules = [
  `The competition is open to women aged ${competition.minimumAge} to ${competition.maximumAge}, inclusive.`,
  `Each participant may enter up to ${competition.weeklyEntries} Kolams per week, with two clear photographs per entry.`,
  "All Kolams must be original, handmade and creative.",
  "AI-generated Kolam images and other people's Kolams are not accepted.",
  "Religious deity designs are not accepted.",
  "Social awareness and healthcare-related themes are encouraged.",
  "The judges' decision will be final.",
  "Collect prizes in person at an approved RIO hospital unit. Prize payments through GPay or NEFT are unavailable.",
];

export const faqs = [
  ["Who can participate in the competition?", "The competition is open to women aged 18 to 60, inclusive."],
  ["How many Kolams can I submit each week?", "Each participant can submit a maximum of two Kolam entries per week."],
  ["How many photographs are required?", "Two photographs are required for each entry: one showing your Kolam with your name and another showing you alongside the same Kolam."],
  ["Can I submit an AI-generated Kolam image?", "No. Only original handmade Kolams are accepted."],
  ["When will the winners be announced?", "Weekly winners will appear on this website after results are approved."],
  ["How can I collect my prize?", "Prizes must be collected in person at an approved RIO hospital unit. The organizers will provide the final collection instructions."],
];

export const branches = [
  ["Madurai (Main)", "Tuticorin Ring Road, Masthanpatti Rd, opposite Annamalaiar School, Madurai 625020"],
  ["Southwing, Madurai", "41 Madakulam Main Rd, Pasumpon Nagar, Palanganatham 625003"],
  ["Dindigul", "10 Palani Rd, New Agraharam, Govindapuram, Dindigul 624001"],
  ["Thanjavur", "21/3082, 1st St, VOC Nagar, Parisutham Nagar, Thanjavur 613007"],
];

export const socials = [
  ["Instagram", "https://instagram.com/riochildrenhospitals"],
  ["YouTube", "https://youtube.com/@riochildrenshospital"],
];

export const legalLinks: { terms?: string; privacy?: string } = {};

export const previousGallery: readonly CampaignAsset[] = [];

export type Sponsor = { name: string; logo: string };
export const approvedSponsor: Sponsor | undefined = undefined;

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
    alt: "A complete white Kolam with the example name Anu written in white powder below it" },
  { src: "/images/kolam-with-participant-demonstration.webp", width: 1200, height: 900,
    alt: "A woman in a teal sari standing beside the same completed white Kolam" },
];

export const pendingConfirmations = [
  "Round deadlines and announcement times", "Prize details, photographs and collection ID",
  "Pothys sponsorship and official logo", "Chairman-approved theme and creative assets",
  "Previous competition photographs and winners",
  "Dedicated contact number and WhatsApp", "Terms, applicable privacy policy and final language",
  "Social media rules and upload restrictions", "Certificate templates and eligibility", "Returning verification method",
];
