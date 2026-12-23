import type { ReactNode } from "react";
import { competition, registrationFields } from "./content";

export function Bilingual({ children, tamil }: { children: ReactNode; tamil: ReactNode }) {
  return <span className="bilingual"><span className="english-copy">{children}</span><span className="tamil-copy" lang="ta">{tamil}</span></span>;
}

export const tamilFields: Record<keyof typeof registrationFields, string> = {
  fullName: "முழுப் பெயர்",
  age: "வயது",
  whatsapp: "வாட்ஸ்அப் எண்",
  locality: "பகுதி / ஊர்",
  address: "முழு முகவரி",
};

const tamilCopy: Record<string, string> = {
  "Each photograph must be non-empty and 50 MB or smaller.": "ஒவ்வொரு புகைப்படமும் காலியாக இருக்கக்கூடாது. அதிகபட்ச அளவு 50 MB.",
  "We could not confirm your registration. Try again. If your number is already registered and you did not receive a code, request code recovery below.": "உங்கள் பதிவை உறுதிசெய்ய முடியவில்லை. மீண்டும் முயலுங்கள். உங்கள் எண் ஏற்கெனவே பதிவாகி, குறியீடு கிடைக்கவில்லை என்றால் கீழே குறியீடு மீட்பைக் கோருங்கள்.",
  "We could not confirm that your entry was submitted. Both photos are still selected. Retry the upload to confirm.": "உங்கள் கோலம் சமர்ப்பிக்கப்பட்டதா என்பதை உறுதிசெய்ய முடியவில்லை. இரண்டு புகைப்படங்களும் தேர்வில் உள்ளன. உறுதிப்படுத்த மீண்டும் பதிவேற்றுங்கள்.",
  "Save this private returning code before closing or refreshing this page.": "இந்தப் பக்கத்தை மூடும் அல்லது புதுப்பிக்கும் முன் இந்தத் தனிப்பட்ட மறுபதிவுக் குறியீட்டைச் சேமியுங்கள்.",
  "Retry checking entry availability": "சமர்ப்பிக்கும் வாய்ப்பை மீண்டும் சரிபார்க்கவும்",
  "Register for the Competition": "போட்டிப் பதிவு",
  "Submit Another Kolam": "மற்றொரு கோலத்தை அனுப்புங்கள்",
  "Private Returning Code": "தனிப்பட்ட மறுபதிவுக் குறியீடு",
  "Paste the full private returning code from your receipt to check entry availability.": "கோலம் அனுப்ப முடியுமா என அறிய, உங்கள் உறுதிப்படுத்தல் பக்கத்திலுள்ள முழுத் தனிப்பட்ட குறியீட்டை ஒட்டுங்கள்.",
  "Only published shortlisted participants may enter the final round.": "வெளியிடப்பட்ட தேர்வுப் பட்டியலில் உள்ளவர்கள் மட்டுமே இறுதிச் சுற்றில் பங்கேற்கலாம்.",
  "Each shortlisted participant can submit only one Kolam entry during the entire final round.": "இறுதிச் சுற்றுக்குத் தேர்வு செய்யப்பட்ட ஒவ்வொரு போட்டியாளரும் இறுதிச் சுற்று முழுவதிலும் ஒரு கோலப் பதிவை மட்டுமே சமர்ப்பிக்கலாம்.",
  "You qualified for the exclusive final round.": "பிரத்தியேக இறுதிச் சுற்றுக்கு நீங்கள் தகுதி பெற்றுள்ளீர்கள்.",
  "You have not qualified for the exclusive final round.": "பிரத்தியேக இறுதிச் சுற்றுக்கு நீங்கள் தகுதி பெறவில்லை.",
  "You can submit a new final-round entry.": "இறுதிச் சுற்றுக்குப் புதிய கோலத்தைச் சமர்ப்பிக்கலாம்.",
  "Your final-round allowance has been used.": "இறுதிச் சுற்றுக்கான உங்கள் சமர்ப்பிப்பு வாய்ப்பைப் பயன்படுத்திவிட்டீர்கள்.",
  "Final-round submissions are currently closed.": "இறுதிச் சுற்றுக்கான சமர்ப்பிப்புகள் தற்போது மூடப்பட்டுள்ளன.",
  "You already submitted an entry today. Your allowance resets at midnight IST.": "இன்று ஏற்கெனவே ஒரு கோலத்தைச் சமர்ப்பித்துவிட்டீர்கள். இந்திய நேரப்படி நள்ளிரவுக்குப் பின் மீண்டும் சமர்ப்பிக்கலாம்.",
  "You have already submitted your final-round entry.": "இறுதிச் சுற்றுக்கான உங்கள் கோலத்தை ஏற்கெனவே சமர்ப்பித்துவிட்டீர்கள்.",
  "Each photograph must be non-empty and 10 MB or smaller.": "ஒவ்வொரு புகைப்படமும் காலியாக இருக்கக்கூடாது. அதிகபட்ச அளவு 10 MB.",
  "Entries are open.": "கோலங்களைச் சமர்ப்பிக்கலாம்.",
  "I allow RIO Hospital for Women and Children to share my submitted photos on its official social media pages. (optional)": "நான் சமர்ப்பிக்கும் படங்களை ரியோ பெண்கள் மற்றும் குழந்தைகள் மருத்துவமனை தனது அதிகாரப்பூர்வ சமூக ஊடகப் பக்கங்களில் பகிர அனுமதிக்கிறேன். (விருப்பம்)",
  "Show your full Kolam clearly.": "முழுக் கோலமும் தெளிவாகத் தெரிய வேண்டும்.",
  "Show yourself with the same Kolam.": "அதே கோலத்துடன் நீங்களும் படத்தில் இருங்கள்.",
  "Thank you for registering!": "பதிவு செய்ததற்கு நன்றி!",
  "Your registration was successful. No competition entry was submitted.": "உங்கள் பதிவு வெற்றிகரமாக முடிந்தது. போட்டிக்கான கோலம் எதுவும் சமர்ப்பிக்கப்படவில்லை.",
  "Entry submitted successfully!": "கோலம் வெற்றிகரமாகச் சமர்ப்பிக்கப்பட்டது!",
  "Your entry has been submitted successfully.": "உங்கள் கோலம் வெற்றிகரமாகச் சமர்ப்பிக்கப்பட்டது.",
  "Registration ID": "பதிவு எண்",
  "Submission ID": "சமர்ப்பிப்பு எண்",
  "Your registration is saved. Your entry is not confirmed yet. Retry both photo uploads below.": "உங்கள் பதிவு சேமிக்கப்பட்டது. உங்கள் கோலப் பதிவு இன்னும் உறுதிசெய்யப்படவில்லை. இரண்டு புகைப்படங்களையும் கீழே மீண்டும் பதிவேற்றுங்கள்.",
  "Please keep your registration ID for future reference.": "பதிவு எண்ணைப் பின்னர் பயன்படுத்தப் பத்திரமாக வைத்துக்கொள்ளுங்கள்.",
  "Save your submission ID and keep your returning code private.": "உங்கள் சமர்ப்பிப்பு எண்ணைச் சேமித்து, மீண்டும் சமர்ப்பிப்பதற்கான குறியீட்டைத் தனிப்பட்டதாக வைத்திருங்கள்.",
  "Save your submission ID.": "உங்கள் சமர்ப்பிப்பு எண்ணைச் சேமிக்கவும்.",
  "The WhatsApp number and private returning code do not match. Check them or request code recovery.": "வாட்ஸ்அப் எண்ணும் தனிப்பட்ட குறியீடும் பொருந்தவில்லை. அவற்றைச் சரிபார்க்கவும் அல்லது குறியீட்டை மீட்கக் கோரவும்.",
  "Registrations are currently closed. Please check the competition schedule for updates.": "தற்போது பதிவுகள் மூடப்பட்டுள்ளன. புதுப்பிப்புகளுக்குப் போட்டி அட்டவணையைப் பாருங்கள்.",
  "Submission limit reached. Check the competition schedule.": "சமர்ப்பிப்பு வரம்பை அடைந்துவிட்டீர்கள். போட்டி அட்டவணையைப் பாருங்கள்.",
  "Accept the competition rules and consent to saving these details.": "போட்டி விதிமுறைகளை ஏற்று, இந்த விவரங்களைச் சேமிக்க ஒப்புதல் அளியுங்கள்.",
  "Confirm you meet the women-only eligibility requirement.": "பெண்களுக்கு மட்டுமே இப்போட்டி என்ற தகுதி நிபந்தனையைப் பூர்த்திசெய்வதை உறுதிசெய்யுங்கள்.",
  "Confirm that you follow RIO Hospital on Instagram.": "ரியோ பெண்கள் மற்றும் குழந்தைகள் மருத்துவமனையின் இன்ஸ்டாகிராம் பக்கத்தைப் பின்தொடர்வதை உறுதிசெய்யுங்கள்.",
  "Enter your full address (up to 500 characters).": "உங்கள் முழு முகவரியை உள்ளிடுங்கள் (அதிகபட்சம் 500 எழுத்துகள்).",
  "Enter a valid 10-digit Indian mobile number, with or without +91.": "+91 உடன் அல்லது இல்லாமல் சரியான 10 இலக்க இந்திய மொபைல் எண்ணை உள்ளிடுங்கள்.",
  "Enter a 10-digit Indian number or an international number with its + country code.": "10 இலக்க இந்திய மொபைல் எண்ணையோ, + நாட்டுக் குறியீட்டுடன் சர்வதேச எண்ணையோ உள்ளிடுங்கள்.",
  "Enter an approved test WhatsApp number.": "அனுமதிக்கப்பட்ட சோதனை வாட்ஸ்அப் எண்ணை உள்ளிடுங்கள்.",
  "Enter your WhatsApp number again so availability can be checked.": "மீதமுள்ள வாய்ப்புகளை அறிய வாட்ஸ்அப் எண்ணை மீண்டும் உள்ளிடுங்கள்.",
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
  "Too many attempts. Please wait a minute and try again.": "பல முறை முயன்றுவிட்டீர்கள். ஒரு நிமிடம் காத்திருந்து மீண்டும் முயலுங்கள்.",
  "This WhatsApp number is registered. Use your private returning code.": "இந்த வாட்ஸ்அப் எண் ஏற்கெனவே பதிவாகியுள்ளது. உங்கள் தனிப்பட்ட குறியீட்டைப் பயன்படுத்துங்கள்.",
  "This WhatsApp number is already registered.": "இந்த வாட்ஸ்அப் எண் ஏற்கெனவே பதிவாகியுள்ளது.",
  "This WhatsApp number is already registered. If you would like to submit another Kolam entry, click the button below.": "இந்த WhatsApp எண் ஏற்கனவே பதிவு செய்யப்பட்டுள்ளது. நீங்கள் மேலும் ஒரு கோலத்தைச் சமர்ப்பிக்க விரும்பினால், கீழே உள்ள பொத்தானைக் கிளிக் செய்யவும்.",
  "Could not save your additional registration details. Check them and try again.": "கூடுதல் பதிவு விவரங்களைச் சேமிக்க முடியவில்லை. அவற்றைச் சரிபார்த்து மீண்டும் முயலுங்கள்.",
  "The private participant proof could not be confirmed.": "பங்கேற்பாளரின் தனிப்பட்ட அடையாளத்தை உறுதிசெய்ய முடியவில்லை.",
  "Photo upload did not complete. Your registration is saved—retry uploading your photographs without registering again.": "புகைப்படப் பதிவேற்றம் முடியவில்லை. உங்கள் பதிவு சேமிக்கப்பட்டுள்ளது. மீண்டும் பதிவு செய்யாமல் புகைப்படங்களைப் பதிவேற்றுங்கள்.",
  "Photo upload could not be completed. Your registration is saved—retry uploading your photographs without registering again.": "புகைப்படப் பதிவேற்றம் முடியவில்லை. உங்கள் பதிவு சேமிக்கப்பட்டுள்ளது. மீண்டும் பதிவு செய்யாமல் புகைப்படங்களைப் பதிவேற்றுங்கள்.",
  "Forgot returning code?": "மறுபதிவுக் குறியீடு மறந்ததா?",
  "Registered WhatsApp number": "பதிவுசெய்த வாட்ஸ்அப் எண்",
  "Enter the Indian WhatsApp number you registered with.": "பதிவுசெய்யப் பயன்படுத்திய இந்திய வாட்ஸ்அப் எண்ணை உள்ளிடுங்கள்.",
  "If the number matches a registration, the team will review your request and contact you on WhatsApp.": "இந்த எண் ஒரு பதிவுடன் பொருந்தினால், குழு உங்கள் கோரிக்கையைப் பரிசீலித்து வாட்ஸ்அப் மூலம் உங்களைத் தொடர்புகொள்ளும்.",
  "We could not check your mobile number and current week.": "மொபைல் எண்ணையும் தற்போதைய போட்டி வாரத்தையும் சரிபார்க்க முடியவில்லை.",
  "The private registration service is unavailable. Try again shortly.": "தற்போது பதிவுச் சேவையைப் பயன்படுத்த முடியவில்லை. சிறிது நேரம் கழித்து முயலுங்கள்.",
  "This WhatsApp number is already registered. Returning-participant verification is not available yet.": "இந்த வாட்ஸ்அப் எண் ஏற்கெனவே பதிவாகியுள்ளது. மறுபதிவுச் சரிபார்ப்பு இன்னும் கிடைக்கவில்லை.",
  "Could not confirm registration. Check that the local backend is running and try again.": "பதிவை உறுதிசெய்ய முடியவில்லை. உள்ளூர்ச் சேவை இயங்குகிறதா என்று சரிபார்த்து மீண்டும் முயலுங்கள்.",
  "Too many requests. Please wait and try again.": "அதிகமான கோரிக்கைகள் அனுப்பப்பட்டுள்ளன. சிறிது நேரம் காத்திருந்து மீண்டும் முயலுங்கள்.",
  "Could not send the request now. Please try again later.": "கோரிக்கையை அனுப்ப முடியவில்லை. சிறிது நேரம் கழித்து முயலுங்கள்.",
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
