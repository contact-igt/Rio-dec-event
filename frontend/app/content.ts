export const competition = {
  title: "Mangaiyarum",
  titleAccent: "Margaliyum",
  organizer: "RIO Hospital for Women and Children",
  minimumAge: 18,
  maximumAge: 60,
  site: "https://www.riochildrenshospital.com/",
  winnerNote: "No results have been published for this week.",
  notice: "Only original handmade Kolams are accepted. AI-generated Kolam images are not permitted.",
};

export const rio2026 = {
  tamilTitle: "மங்கையரும் மார்கழியும்",
  startsOn: "2026-12-16",
  endsOn: "2027-01-16",
  shortlistLimit: 10,
  rounds: [
    { opensOn: "2026-12-16", closesOn: "2026-12-26", shortlistOn: "2026-12-27" },
    { opensOn: "2026-12-27", closesOn: "2027-01-02", shortlistOn: "2027-01-03" },
    { opensOn: "2027-01-03", closesOn: "2027-01-09", shortlistOn: "2027-01-10" },
  ],
  finalOpensOn: "2027-01-11",
  finalClosesOn: "2027-01-15",
  finalistsOn: "2027-01-16",
  winnersOn: "2027-01-17",
} as const;

export const weeks = rio2026.rounds.map((_, index) => `Week ${index + 1}`);
export const campaignName = `${competition.title} ${competition.titleAccent}`;

const sponsorImageRoot = "/images/sponsors/";
export const defaultSponsors = [
  { name: "Theni Anantham", logos: ["theni-anantham-en.jpeg", "theni-anantham-ta.jpeg"].map((file) => sponsorImageRoot + file) },
  { name: "Thangamayil", logos: ["thangamayil-en.png", "thangamayil-ta.png"].map((file) => sponsorImageRoot + file) },
  { name: "Bella, Bella Baby Happy and Seni", logos: ["bella.jpeg", "bella-baby-happy.jpeg", "seni.jpeg"].map((file) => sponsorImageRoot + file) },
  { name: "Anaamalais Toyota Madurai", logos: [sponsorImageRoot + "anaamalais-toyota-madurai.webp"] },
];

export type CampaignAsset = { src: string; alt: string };
export type CampaignPhoto = CampaignAsset & { width: number; height: number; mobileSrc?: string };

export const prizes = [{ label: "First Prize" }, { label: "Second Prize" }, { label: "Third Prize" }] as const;

export const prizePosition = (position: number) => prizes[position - 1]?.label ?? `Prize ${position}`;
export const seasonTwoPrizes = [
  { position: 1, title: "Refrigerator", details: "பிரிட்ஜ்", artwork: "refrigerator" },
  { position: 2, title: "32-inch LED TV", details: "32″ LED டிவி", artwork: "led-tv" },
  { position: 3, title: "Silk Saree", details: "பட்டுச் சேலை", artwork: "silk-saree" },
] as const;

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
  ["Register Once", "Register once per competition. Save your unique registration ID and private returning code."],
  ["Create Your Kolam", "Create an original handmade Kolam using your own creativity."],
  ["Upload Your Photographs", "Use your registered WhatsApp number and returning code to submit one Kolam a day. Include your Kolam alone and a photo of you with it."],
  ["Await the Results", "Check the round shortlist. Published shortlisted participants can enter the final round with a new Kolam."],
];

export const rules = [
  [`The competition is open to women aged ${competition.minimumAge} to ${competition.maximumAge}, inclusive.`,
    `${competition.minimumAge} முதல் ${competition.maximumAge} வயது வரையிலான பெண்கள் இப்போட்டியில் பங்கேற்கலாம்.`],
  ["Register once per competition and keep your registration ID. Use your registered WhatsApp number and private returning code to submit one Kolam per day.",
    "ஒரு போட்டிக்கு ஒருமுறை பதிவு செய்தால் போதும். பதிவு எண்ணைப் பத்திரமாக வைத்திருங்கள். பதிவுசெய்த வாட்ஸ்அப் எண்ணையும் தனிப்பட்ட மறுபதிவுக் குறியீட்டையும் பயன்படுத்தி நாளுக்கு ஒரு கோலத்தைச் சமர்ப்பிக்கலாம்."],
  ["Eligible women from anywhere in Tamil Nadu can participate.", "தமிழ்நாடு முழுவதும் தகுதியுள்ள பெண்கள் இப்போட்டியில் பங்கேற்கலாம்."],
  ["All Kolams must be original, handmade and creative.", "அனைத்துக் கோலங்களும் சொந்த வடிவமைப்பில், கையால் வரையப்பட்டு, படைப்பாற்றலுடன் இருக்க வேண்டும்."],
  ["AI-generated Kolam images and other people's Kolams are not accepted.", "செயற்கை நுண்ணறிவால் உருவாக்கப்பட்ட கோலப் படங்களும் பிறர் வரைந்த கோலங்களும் ஏற்கப்படாது."],
  ["Choose decorative themes.", "அலங்கார வடிவங்களைத் தேர்ந்தெடுங்கள்."],
  ["Only one Kolam per participant can be shortlisted in each general round.", "ஒவ்வொரு பொதுச் சுற்றிலும் ஒரு பங்கேற்பாளரின் ஒரு கோலம் மட்டுமே இறுதிச் சுற்றுக்குத் தேர்வாகலாம்."],
  ["Each participant can win only one final prize.", "ஒவ்வொரு பங்கேற்பாளரும் இறுதியில் ஒரு பரிசை மட்டுமே வெல்ல முடியும்."],
  ["Social awareness and healthcare-related themes are welcome as optional themes.", "சமூக விழிப்புணர்வு மற்றும் உடல்நலம் சார்ந்த கருப்பொருள்களையும் விருப்பப்பட்டால் தேர்ந்தெடுக்கலாம்."],
  ["The judges' decision is final.", "நடுவர்களின் தீர்ப்பே இறுதியானது."],
  ["Participants must follow RIO Hospital on Instagram to be eligible for shortlisting and receiving prizes.",
    "தேர்வுப் பட்டியலில் இடம்பெறவும் பரிசுகளைப் பெறவும் பங்கேற்பாளர்கள் ரியோ மருத்துவமனையை இன்ஸ்டாகிராமில் பின்தொடர வேண்டும்."],
  ["Winners must collect their prizes in person. Prizes will not be delivered.",
    "வெற்றியாளர்கள் பரிசுகளை நேரில் பெற்றுக்கொள்ள வேண்டும். பரிசுகள் அனுப்பி வைக்கப்படாது."],
  ["Prizes must be collected within one week of the results announcement. Unclaimed prizes will not be provided after this period.",
    "முடிவுகள் அறிவிக்கப்பட்ட ஒரு வாரத்திற்குள் பரிசுகளைப் பெற்றுக்கொள்ள வேண்டும். அதன் பின்னர் பரிசுகள் வழங்கப்படாது."],
  ["Prize collection is at an approved RIO hospital unit. Prize payments through GPay or NEFT are unavailable.",
    "அங்கீகரிக்கப்பட்ட ரியோ பெண்கள் மற்றும் குழந்தைகள் மருத்துவமனைக் கிளையில் பரிசுகளைப் பெற்றுக்கொள்ளலாம். GPay அல்லது NEFT மூலம் பரிசுத் தொகை வழங்கப்படாது."],
  ["Submit one clear photograph of the complete Kolam and one clear photograph of yourself with the same Kolam.",
    "முழுக் கோலமும் தெரியும் ஒரு தெளிவான புகைப்படத்தையும் அதே கோலத்துடன் நீங்கள் இருக்கும் ஒரு தெளிவான புகைப்படத்தையும் சமர்ப்பியுங்கள்."],
  ["Published shortlisted participants qualify for the final round. Submit a new Kolam for final judging.",
    "வெளியிடப்பட்ட தேர்வுப் பட்டியலில் உள்ள பங்கேற்பாளர்கள் இறுதிச் சுற்றுக்குத் தகுதி பெறுவார்கள். இறுதி மதிப்பீட்டுக்குப் புதிய கோலத்தைச் சமர்ப்பியுங்கள்."],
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
    label: "Overall Visual Appeal",
    tamilLabel: "ஒட்டுமொத்த காட்சி அழகு",
    description: "The overall harmony and impact of the design.",
    tamilDescription: "கோலத்தின் ஒட்டுமொத்த அழகும் காட்சி ஈர்ப்பும்.",
    weight: 25,
    icon: "photo",
  },
  {
    label: "Complexity",
    tamilLabel: "வடிவமைப்பின் நுணுக்கம்",
    description: "The intricacy of the pattern and the skill needed to create it.",
    tamilDescription: "கோலத்தின் நுணுக்கமும் அதை உருவாக்கத் தேவையான கலைத்திறனும்.",
    weight: 25,
    icon: "register",
  },
] as const;

export const legacyJudgingCriteria = [
  ...judgingCriteria.slice(0, 2),
  { label: "Symmetry & Balance", tamilLabel: "சமச்சீர் மற்றும் சமநிலை",
    description: "Balanced arrangement and consistent patterns.", tamilDescription: "சமநிலையான அமைப்பும் சீரான வடிவங்களும்.",
    weight: 20, icon: "balance" },
  { ...judgingCriteria[2], weight: 15 },
  { ...judgingCriteria[3], weight: 15 },
] as const;

export const legacyParticipationRule = [
  "Each participant may enter up to two Kolams per week, with two clear photographs per entry.",
  "ஒவ்வொரு பங்கேற்பாளரும் வாரத்திற்கு இரண்டு கோலங்களைச் சமர்ப்பிக்கலாம். ஒவ்வொரு கோலத்திற்கும் இரண்டு தெளிவான புகைப்படங்கள் தேவை.",
] as const;

export const faqs = [
  ["Who can participate in the competition?", "Women aged 18 to 60, inclusive, from anywhere in Tamil Nadu can participate."],
  ["How many Kolams can I submit?", "Submit one Kolam per day using your registered WhatsApp number and private returning code. You do not need to register again."],
  ["How many photographs are required?", "Two photographs are required for each entry: one showing your Kolam and another showing you alongside the same Kolam."],
  ["Can I submit an AI-generated Kolam image?", "No. Only original handmade Kolams are accepted."],
  ["When will the winners be announced?", "Published shortlisted participants can enter the final round with a new Kolam. See the competition schedule for the final announcement date."],
  ["How can I collect my prize?", "Collect your prize in person at an approved RIO hospital unit within one week of the results announcement. Courier delivery is unavailable."],
];

export const branches = [
  ["Madurai (Main)", "Tuticorin Ring Road, Masthanpatti Rd, opposite Annamalaiar School, Madurai 625020"],
  ["Southwing, Madurai", "41 Madakulam Main Rd, Pasumpon Nagar, Palanganatham 625003"],
  ["Dindigul", "10 Palani Rd, New Agraharam, Govindapuram, Dindigul 624001"],
  ["Thanjavur", "21/3082, 1st St, VOC Nagar, Parisutham Nagar, Thanjavur 613007"],
];

export const instagram = "https://www.instagram.com/riochildrenhospitals/";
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
  displayLogo: "/images/rio-hospital-logo-display.webp",
  heroArtwork: { src: "/images/margazhi-courtyard.webp", mobileSrc: "/images/margazhi-courtyard-800.webp", width: 1672, height: 941 },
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
  { src: "/images/kolam-demonstration.webp", mobileSrc: "/images/kolam-demonstration-800.webp", width: 1200, height: 900,
    alt: "A complete white Kolam in a sunlit courtyard" },
  { src: "/images/kolam-with-participant-demonstration.webp", mobileSrc: "/images/kolam-with-participant-demonstration-800.webp", width: 1200, height: 900,
    alt: "A woman in a teal sari standing beside the same completed white Kolam" },
];

export const pendingConfirmations = [
  "Round deadlines and announcement times", "Prize details, photographs and collection ID",
  "Approved sponsor logos", "Chairman-approved theme and creative assets",
  "Previous competition photographs and winners",
  "Dedicated contact number and WhatsApp", "Terms, applicable privacy policy and final language",
  "Social media rules and upload restrictions", "Certificate templates and eligibility", "Returning verification method",
];
