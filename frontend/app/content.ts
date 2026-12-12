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
  winnerNote: "No results have been published for this week.",
  notice: "Only original handmade Kolams are accepted. AI-generated Kolam images are not permitted.",
};

export const weeks = Array.from({ length: competition.rounds }, (_, index) => `Week ${index + 1}`);
export const campaignName = `${competition.title} ${competition.titleAccent}`;

export type CampaignAsset = { src: string; alt: string };
export type CampaignPhoto = CampaignAsset & { width: number; height: number };

export const prizes = [{ label: "First Prize" }, { label: "Second Prize" }, { label: "Third Prize" }] as const;

export const prizePosition = (position: number) => prizes[position - 1]?.label ?? `Prize ${position}`;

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
  [`The competition is open to women aged ${competition.minimumAge} to ${competition.maximumAge}, inclusive.`,
    `${competition.minimumAge} முதல் ${competition.maximumAge} வயது வரையிலான பெண்கள் இப்போட்டியில் பங்கேற்கலாம்.`],
  [`Each participant may enter up to ${competition.weeklyEntries} Kolams per week, with two clear photographs per entry.`,
    `ஒவ்வொரு பங்கேற்பாளரும் வாரத்திற்கு அதிகபட்சம் ${competition.weeklyEntries} கோலங்களைச் சமர்ப்பிக்கலாம். ஒவ்வொரு கோலத்திற்கும் இரண்டு தெளிவான புகைப்படங்கள் தேவை.`],
  ["All Kolams must be original, handmade and creative.", "அனைத்துக் கோலங்களும் சொந்த வடிவமைப்பில், கையால் வரையப்பட்டு, படைப்பாற்றலுடன் இருக்க வேண்டும்."],
  ["AI-generated Kolam images and other people's Kolams are not accepted.", "செயற்கை நுண்ணறிவால் உருவாக்கப்பட்ட கோலப் படங்களும் பிறர் வரைந்த கோலங்களும் ஏற்கப்படாது."],
  ["To maintain the artistic focus of the competition, Kolam designs featuring religious deities or sacred figures are not permitted.",
    "போட்டியின் கலைநயத்தைப் பேணும் வகையில், மதத் தெய்வங்கள் அல்லது புனித உருவங்கள் இடம்பெற்ற கோலங்கள் அனுமதிக்கப்படாது."],
  ["Choose decorative themes.", "அலங்கார வடிவங்களைத் தேர்ந்தெடுங்கள்."],
  ["Only one Kolam per participant can be shortlisted each week.", "வாரந்தோறும் ஒவ்வொரு பங்கேற்பாளரின் ஒரு கோலம் மட்டுமே இறுதிச் சுற்றுக்குத் தேர்வாகலாம்."],
  ["Each participant can win only one final prize.", "ஒவ்வொரு பங்கேற்பாளரும் இறுதியில் ஒரு பரிசை மட்டுமே வெல்ல முடியும்."],
  ["Social awareness and healthcare-related themes are welcome as optional themes.", "சமூக விழிப்புணர்வு மற்றும் உடல்நலம் சார்ந்த கருப்பொருள்களையும் விருப்பப்பட்டால் தேர்ந்தெடுக்கலாம்."],
  ["The judges' decision will be final.", "நடுவர்களின் முடிவே இறுதியானது."],
  ["Collect prizes in person at an approved RIO hospital unit. Prize payments through GPay or NEFT are unavailable.",
    "அங்கீகரிக்கப்பட்ட ரியோ மருத்துவமனைக் கிளையில் பரிசுகளை நேரில் பெற்றுக்கொள்ள வேண்டும். GPay அல்லது NEFT மூலம் பரிசுத் தொகை வழங்கப்படாது."],
  ["Submit one clear photograph of the complete Kolam and one clear photograph of yourself with the same Kolam.",
    "முழுக் கோலமும் தெரியும் ஒரு தெளிவான புகைப்படத்தையும் அதே கோலத்துடன் நீங்கள் இருக்கும் ஒரு தெளிவான புகைப்படத்தையும் சமர்ப்பியுங்கள்."],
  ["Weekly shortlisted entries qualify for combined final judging. Final winners are announced at the end of the competition.",
    "வாரந்தோறும் தேர்வான கோலங்கள் ஒருங்கிணைந்த இறுதிச் சுற்று மதிப்பீட்டுக்குத் தகுதி பெறும். போட்டியின் முடிவில் இறுதி வெற்றியாளர்கள் அறிவிக்கப்படுவார்கள்."],
] as const;

export const judgingCriteria = [
  {
    label: "Creativity & Originality",
    tamilLabel: "படைப்பாற்றல் மற்றும் தனித்துவம்",
    description: "Original ideas and creative use of traditional Kolam techniques.",
    tamilDescription: "புதுமையான சிந்தனையும் பாரம்பரிய கோல முறைகளின் படைப்பாற்றலான பயன்பாடும்.",
    weight: 25,
    icon: "kolam",
  },
  {
    label: "Precision & Neatness",
    tamilLabel: "துல்லியம் மற்றும் நேர்த்தி",
    description: "Clean lines and careful finishing.",
    tamilDescription: "தெளிவான கோடுகளும் நேர்த்தியான வடிவமைப்பும்.",
    weight: 25,
    icon: "precision",
  },
  {
    label: "Symmetry & Balance",
    tamilLabel: "சமச்சீர் மற்றும் சமநிலை",
    description: "Balanced arrangement and consistent patterns.",
    tamilDescription: "சமநிலையான அமைப்பும் சீரான வடிவங்களும்.",
    weight: 20,
    icon: "balance",
  },
  {
    label: "Overall Visual Appeal",
    tamilLabel: "ஒட்டுமொத்த காட்சி அழகு",
    description: "The overall harmony and impact of the design.",
    tamilDescription: "கோலத்தின் ஒட்டுமொத்த அழகும் காட்சி ஈர்ப்பும்.",
    weight: 15,
    icon: "photo",
  },
  {
    label: "Complexity",
    tamilLabel: "வடிவமைப்பின் நுணுக்கம்",
    description: "The intricacy of the pattern and the skill needed to create it.",
    tamilDescription: "கோலத்தின் நுணுக்கமும் அதை உருவாக்கத் தேவையான கலைத்திறனும்.",
    weight: 15,
    icon: "register",
  },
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
