import type { ReactNode } from "react";
import { competition, registrationFields } from "./content";

export function Bilingual({ children, tamil }: { children: ReactNode; tamil: ReactNode }) {
  return <>{children}<span className="tamil-copy" lang="ta">{tamil}</span></>;
}

export const tamilFields: Record<keyof typeof registrationFields, string> = {
  fullName: "முழுப் பெயர்",
  relation: "தந்தை / கணவர் பெயர்",
  age: "வயது",
  whatsapp: "வாட்ஸ்அப் எண்",
  email: "மின்னஞ்சல் முகவரி",
  locality: "பகுதி / ஊர்",
  address: "முழு முகவரி",
};

const tamilCopy: Record<string, string> = {
  "Register for the Competition": "போட்டிக்குப் பதிவு செய்யுங்கள்",
  "Submit Another Kolam": "மற்றொரு கோலத்தைச் சமர்ப்பிக்கவும்",
  "Upload your Kolam photo and a photo of yourself with your Kolam. Use JPEG or PNG, up to 5 MB each.": "உங்கள் கோலத்தின் புகைப்படத்தையும், அதே கோலத்துடன் நீங்கள் இருக்கும் புகைப்படத்தையும் பதிவேற்றுங்கள். ஒவ்வொரு படமும் JPEG அல்லது PNG வடிவில், அதிகபட்சம் 5 MB அளவில் இருக்க வேண்டும்.",
  "Local registration test. Use synthetic details only. Photos are optional previews and stay in this browser.": "இது உள்ளூர்ப் பதிவுச் சோதனை. மாதிரி விவரங்களை மட்டும் பயன்படுத்துங்கள். புகைப்படங்களை விருப்பப்பட்டால் முன்னோட்டமாகப் பார்க்கலாம். அவை இந்த உலாவியிலேயே இருக்கும்.",
  "Development preview · Details and photos stay in this browser. Submission is disabled.": "இது உருவாக்க முன்னோட்டம். விவரங்களும் புகைப்படங்களும் இந்த உலாவியிலேயே இருக்கும். சமர்ப்பிக்க முடியாது.",
  "Private Returning Code": "மீண்டும் சமர்ப்பிப்பதற்கான தனிப்பட்ட குறியீடு",
  "Follow on Instagram": "இன்ஸ்டாகிராமில் பின்தொடருங்கள்",
  "Checking the competition week and submission chances…": "போட்டி வாரமும், மீதமுள்ள சமர்ப்பிப்பு வாய்ப்புகளும் சரிபார்க்கப்படுகின்றன…",
  "Enter your code to check your weekly allowance.": "இந்த வாரம் எத்தனை கோலங்களைச் சமர்ப்பிக்கலாம் என்பதை அறிய, உங்கள் குறியீட்டை உள்ளிடுங்கள்.",
  "I agree to allow RIO Hospital for Women and Children to use my submitted competition photos on its official social media pages. (optional)": "போட்டிக்காக நான் சமர்ப்பிக்கும் புகைப்படங்களை ரியோ மகளிர் மற்றும் குழந்தைகள் மருத்துவமனை தனது அதிகாரப்பூர்வ சமூக ஊடகப் பக்கங்களில் பயன்படுத்த அனுமதிக்கிறேன். (விருப்பம்)",
  "Kolam Photo": "கோலத்தின் புகைப்படம்",
  "Person with Kolam": "கோலத்துடன் பங்கேற்பாளரின் புகைப்படம்",
  "Upload a clear photograph of your Kolam.": "உங்கள் கோலம் முழுமையாகத் தெரியும் தெளிவான புகைப்படத்தைப் பதிவேற்றுங்கள்.",
  "Upload a photograph of yourself alongside the same Kolam.": "அதே கோலத்துடன் நீங்கள் இருக்கும் தெளிவான புகைப்படத்தைப் பதிவேற்றுங்கள்.",
  "Choose file": "கோப்பைத் தேர்ந்தெடுக்கவும்",
  "No file chosen": "கோப்பு தேர்ந்தெடுக்கப்படவில்லை",
  "Replace": "மாற்றவும்",
  "Checking photo...": "புகைப்படம் சரிபார்க்கப்படுகிறது…",
  "Retry photo check": "புகைப்படத்தை மீண்டும் சரிபார்க்கவும்",
  "Submit Entry": "கோலத்தைச் சமர்ப்பிக்கவும்",
  "Register participant": "பங்கேற்பாளரைப் பதிவு செய்யவும்",
  "Retry Photo Upload": "புகைப்படங்களை மீண்டும் பதிவேற்றவும்",
  "Back to first-time registration": "முதல் பதிவுக்குத் திரும்பவும்",
  "Already Registered? Submit Another Kolam": "ஏற்கெனவே பதிவு செய்துவிட்டீர்களா? மற்றொரு கோலத்தைச் சமர்ப்பிக்கவும்",
  "Thank you for registering!": "பதிவு செய்ததற்கு நன்றி!",
  "Your registration was successful. No competition entry was submitted.": "உங்கள் பதிவு வெற்றிகரமாக முடிந்தது. போட்டிக்கான கோலம் எதுவும் சமர்ப்பிக்கப்படவில்லை.",
  "Entry submitted successfully!": "கோலம் வெற்றிகரமாகச் சமர்ப்பிக்கப்பட்டது!",
  "Your entry has been submitted successfully.": "உங்கள் கோலம் வெற்றிகரமாகச் சமர்ப்பிக்கப்பட்டது.",
  "Registration ID": "பதிவு எண்",
  "Submission ID": "சமர்ப்பிப்பு எண்",
  "Registration ID (Registration Saved)": "பதிவு எண் (பதிவு சேமிக்கப்பட்டது)",
  "Registration saved. Retry your photo upload below.": "பதிவு சேமிக்கப்பட்டது. கீழே உங்கள் புகைப்படங்களை மீண்டும் பதிவேற்றுங்கள்.",
  "Please keep your registration ID for future reference.": "பதிவு எண்ணைப் பின்னர் பயன்படுத்தப் பத்திரமாக வைத்துக்கொள்ளுங்கள்.",
  "Save your Registration ID, Submission ID and Returning Code for future entries.": "அடுத்த முறை சமர்ப்பிக்க, பதிவு எண், சமர்ப்பிப்பு எண் மற்றும் மீண்டும் சமர்ப்பிப்பதற்கான தனிப்பட்ட குறியீட்டைப் பத்திரமாக வைத்துக்கொள்ளுங்கள்.",
  "Save your Registration ID and Submission ID.": "உங்கள் பதிவு எண்ணையும் சமர்ப்பிப்பு எண்ணையும் பத்திரமாக வைத்துக்கொள்ளுங்கள்.",
  "Submit another entry": "மற்றொரு கோலத்தைச் சமர்ப்பிக்கவும்",
  "Submitting…": "சமர்ப்பிக்கப்படுகிறது…",
  "Registering…": "பதிவு செய்யப்படுகிறது…",
  "Saving registration…": "பதிவு சேமிக்கப்படுகிறது…",
  "Uploading photos…": "புகைப்படங்கள் பதிவேற்றப்படுகின்றன…",
  "Registrations are currently closed. Please check the competition schedule for updates.": "தற்போது பதிவுகள் மூடப்பட்டுள்ளன. புதுப்பிப்புகளுக்குப் போட்டி அட்டவணையைப் பாருங்கள்.",
  "Weekly limit reached. You can submit again when the next week opens.": "இந்த வாரச் சமர்ப்பிப்பு வரம்பை அடைந்துவிட்டீர்கள். அடுத்த வாரத்திற்கான சமர்ப்பிப்புகள் தொடங்கியதும் மீண்டும் சமர்ப்பிக்கலாம்.",
  "Enter a valid email address or leave it blank.": "சரியான மின்னஞ்சல் முகவரியை உள்ளிடுங்கள் அல்லது இந்தப் புலத்தைக் காலியாக விடுங்கள்.",
  "Accept the competition rules and consent to saving these details.": "போட்டி விதிமுறைகளை ஏற்று, இந்த விவரங்களைச் சேமிக்க ஒப்புதல் அளியுங்கள்.",
  "Confirm you meet the women-only eligibility requirement.": "பெண்களுக்கு மட்டுமே இப்போட்டி என்ற தகுதி நிபந்தனையைப் பூர்த்திசெய்வதை உறுதிசெய்யுங்கள்.",
  "Confirm that you follow RIO Hospital on Instagram.": "ரியோ மருத்துவமனையின் இன்ஸ்டாகிராம் பக்கத்தைப் பின்தொடர்வதை உறுதிசெய்யுங்கள்.",
  "Enter your full address (up to 500 characters).": "உங்கள் முழு முகவரியை உள்ளிடுங்கள் (அதிகபட்சம் 500 எழுத்துகள்).",
  "Enter a valid 10-digit Indian mobile number, with or without +91.": "+91 உடன் அல்லது இல்லாமல் சரியான 10 இலக்க இந்திய மொபைல் எண்ணை உள்ளிடுங்கள்.",
  "Enter a 10-digit Indian number or an international number with its + country code.": "10 இலக்க இந்திய மொபைல் எண்ணையோ, + நாட்டுக் குறியீட்டுடன் சர்வதேச எண்ணையோ உள்ளிடுங்கள்.",
  "Enter an approved test WhatsApp number.": "அனுமதிக்கப்பட்ட சோதனை வாட்ஸ்அப் எண்ணை உள்ளிடுங்கள்.",
  "Enter your WhatsApp number again so availability can be checked.": "சமர்ப்பிப்பு வாய்ப்புகளைச் சரிபார்க்க, வாட்ஸ்அப் எண்ணை மீண்டும் உள்ளிடுங்கள்.",
  "Enter your complete private returning code.": "மீண்டும் சமர்ப்பிப்பதற்கான தனிப்பட்ட குறியீட்டை முழுமையாக உள்ளிடுங்கள்.",
  "Wait for your private returning code to be verified, then submit again.": "உங்கள் தனிப்பட்ட குறியீடு சரிபார்க்கப்படும் வரை காத்திருந்து, பின்னர் மீண்டும் சமர்ப்பியுங்கள்.",
  "Check the WhatsApp number and its private returning code.": "வாட்ஸ்அப் எண்ணையும் அதற்குரிய தனிப்பட்ட குறியீட்டையும் சரிபார்க்கவும்.",
  "Choose a Kolam Photo.": "கோலத்தின் புகைப்படத்தைத் தேர்ந்தெடுங்கள்.",
  "Choose a Person with Kolam photo.": "கோலத்துடன் நீங்கள் இருக்கும் புகைப்படத்தைத் தேர்ந்தெடுங்கள்.",
  "Choose a JPEG or PNG photograph.": "JPEG அல்லது PNG வடிவிலான புகைப்படத்தைத் தேர்ந்தெடுங்கள்.",
  "Each photograph must be non-empty and 5 MB or smaller.": "ஒவ்வொரு புகைப்படக் கோப்பும் காலியாக இல்லாமல், 5 MB அல்லது அதற்குக் குறைவான அளவில் இருக்க வேண்டும்.",
  "Each photograph must be 5 MB or smaller, and both together under 11 MB.": "ஒவ்வொரு புகைப்படமும் 5 MB அல்லது அதற்குக் குறைவாகவும், இரண்டும் சேர்த்து 11 MB-க்குக் குறைவாகவும் இருக்க வேண்டும்.",
  "Keep both photographs under 10.5 MB total.": "இரண்டு புகைப்படங்களின் மொத்த அளவும் 10.5 MB-க்குக் குறைவாக இருக்க வேண்டும்.",
  "Choose an image file.": "ஒரு படக் கோப்பைத் தேர்ந்தெடுங்கள்.",
  "This image cannot be displayed. Please choose another file.": "இந்தப் படத்தைக் காட்ட முடியவில்லை. வேறொரு கோப்பைத் தேர்ந்தெடுங்கள்.",
  "Choose two different photos.": "இரண்டு வெவ்வேறு புகைப்படங்களைத் தேர்ந்தெடுங்கள்.",
  "Could not verify this photo. Retry or choose a clearer Person with Kolam photo.": "இந்தப் புகைப்படத்தைச் சரிபார்க்க முடியவில்லை. மீண்டும் முயலுங்கள் அல்லது கோலத்துடன் நீங்கள் இருக்கும் தெளிவான படத்தைத் தேர்ந்தெடுங்கள்.",
  "No person detected. Please upload a photo of yourself with your Kolam.": "புகைப்படத்தில் நபர் இருப்பதைக் கண்டறிய முடியவில்லை. உங்கள் கோலத்துடன் நீங்கள் இருக்கும் புகைப்படத்தைப் பதிவேற்றுங்கள்.",
  "Wait for the photo check to finish.": "புகைப்படச் சரிபார்ப்பு முடியும் வரை காத்திருங்கள்.",
  "Wait for the competition week to be checked, then submit again.": "போட்டி வாரம் சரிபார்க்கப்படும் வரை காத்திருந்து, பிறகு மீண்டும் சமர்ப்பியுங்கள்.",
  "Check your registration details.": "உங்கள் பதிவு விவரங்களைச் சரிபாருங்கள்.",
  "Registration is unavailable on this page.": "இந்தப் பக்கத்தில் பதிவு செய்ய முடியாது.",
  "Registration is temporarily unavailable. Please try again.": "தற்போது பதிவு செய்ய முடியவில்லை. மீண்டும் முயலுங்கள்.",
  "Too many attempts. Please wait a minute and try again.": "அதிகமுறை முயன்றுள்ளீர்கள். ஒரு நிமிடம் காத்திருந்து மீண்டும் முயலுங்கள்.",
  "This WhatsApp number is registered. Use your private returning code.": "இந்த வாட்ஸ்அப் எண் ஏற்கெனவே பதிவாகியுள்ளது. உங்கள் தனிப்பட்ட குறியீட்டைப் பயன்படுத்துங்கள்.",
  "This WhatsApp number is already registered.": "இந்த வாட்ஸ்அப் எண் ஏற்கெனவே பதிவாகியுள்ளது.",
  "Could not save your additional registration details. Check them and try again.": "கூடுதல் பதிவு விவரங்களைச் சேமிக்க முடியவில்லை. அவற்றைச் சரிபார்த்து மீண்டும் முயலுங்கள்.",
  "The private participant proof could not be confirmed.": "பங்கேற்பாளரின் தனிப்பட்ட அடையாளத்தை உறுதிசெய்ய முடியவில்லை.",
  "Photo upload did not complete. Your registration is saved—retry uploading your photographs without registering again.": "புகைப்படப் பதிவேற்றம் முடியவில்லை. உங்கள் பதிவு சேமிக்கப்பட்டுள்ளது. மீண்டும் பதிவு செய்யாமல் புகைப்படங்களைப் பதிவேற்றுங்கள்.",
  "Photo upload could not be completed. Your registration is saved—retry uploading your photographs without registering again.": "புகைப்படப் பதிவேற்றம் முடியவில்லை. உங்கள் பதிவு சேமிக்கப்பட்டுள்ளது. மீண்டும் பதிவு செய்யாமல் புகைப்படங்களைப் பதிவேற்றுங்கள்.",
  "Forgot returning code?": "மீண்டும் சமர்ப்பிக்கும் குறியீட்டை மறந்துவிட்டீர்களா?",
  "Registered WhatsApp number": "பதிவுசெய்த வாட்ஸ்அப் எண்",
  "Sending…": "அனுப்பப்படுகிறது…",
  "Request Recovery": "குறியீட்டை மீட்கக் கோருங்கள்",
  "Enter the Indian WhatsApp number you registered with.": "பதிவுசெய்யப் பயன்படுத்திய இந்திய வாட்ஸ்அப் எண்ணை உள்ளிடுங்கள்.",
  "If the number matches a registration, the team will review your request and contact you on WhatsApp.": "இந்த எண் ஒரு பதிவுடன் பொருந்தினால், குழு உங்கள் கோரிக்கையைப் பரிசீலித்து வாட்ஸ்அப் மூலம் உங்களைத் தொடர்புகொள்ளும்.",
  "Too many requests. Please wait and try again.": "அதிகமான கோரிக்கைகள் அனுப்பப்பட்டுள்ளன. சிறிது நேரம் காத்திருந்து மீண்டும் முயலுங்கள்.",
  "Could not send the request now. Please try again later.": "இப்போது கோரிக்கையை அனுப்ப முடியவில்லை. சிறிது நேரம் கழித்து மீண்டும் முயலுங்கள்.",
};

export function RegistrationText({ text, field }: { text: string; field?: keyof typeof tamilFields }) {
  const limit = /up to (\d+) characters/.exec(text)?.[1];
  const tamil = tamilCopy[text] ?? (field ? (limit
    ? `சரியான விவரத்தை உள்ளிடுங்கள் — ${tamilFields[field]} (அதிகபட்சம் ${limit} எழுத்துகள்).`
    : field === "age" ? `${competition.minimumAge} முதல் ${competition.maximumAge} வரை வயதை முழு எண்ணாக உள்ளிடுங்கள்.`
    : `இந்த விவரத்தைச் சரிபார்த்து உள்ளிடுங்கள் — ${tamilFields[field]}.`)
    : "மேலே உள்ள செய்தியைப் பார்த்து, விவரங்களைச் சரிபார்த்து மீண்டும் முயலுங்கள்.");
  return <Bilingual tamil={tamil}>{text}</Bilingual>;
}
