# UI/UX requirements

> See [[20-Approval-Gates]] for approved scope and current status.

Landing page: hero, hospital/sponsor branding, competition information, schedule, eligibility, prizes, how to participate, Register & Participate, Submit Another Kolam, weekly winners tabs, terms/contact. Mobile-first. Client assets pending.
Form: full name, father's or husband's name, age, WhatsApp number, optional email, locality, full address and required rules acceptance. Local testing enables first-time participant registration and also requires a women-only eligibility attestation. Photo previews can be removed or replaced. The two photos remain required for a future competition entry. Returning preview uses the registered WhatsApp number and images only. Public registration, contact verification and competition entry submission remain disabled.
Admin: secure login, overview, week selector, gallery thumbnails, search/pagination, AI ranking/top 10, flagged filter, winners, certificate/notification status. Detail view: both photos and uploader details, authenticity suspicion (low/suspicious/not evaluated/error), score/comments, manual score/comments, approve controls. Public results show only approved public fields. Use accessible controls and clear loading/error states.

## Permanent interface standards
Apply the design, accessibility, and coding standards in AGENTS.md across all phases. Use verified typography and colours, considered editorial spacing, relevant licensed photography and functional icons. Avoid generic templates, filler, ornamental dots or shapes, excessive effects, and repetitive cards. Test keyboard access, focus, contrast, reduced motion, mobile layout, clarity of errors and all empty states.

## 2026 landing page brief
Use the public [RIO hospital site](https://www.riochildrenshospital.com/) for brand identity and the [Prenatal Yoga page](https://prenatal-yoga-landingpage.vercel.app/) for form-first layout and content rhythm. Use the original RIO logo. Use the existing Kolam artwork across the full hero, with the campaign content and highlights at left. The single registration form sits in the closing section at every width.
Include About, eligibility, participation steps, two-photo guidelines, rules, schedule, prize placeholders, four accessible weekly winner tabs, FAQ, a registration CTA, and a competition-specific footer. Prepare optional sponsor and previous gallery layouts and hide them until approved assets arrive. See [[02-Client-Requirements]] for pending content and [[09-Competition-Rules]] for rules.

## Verified RIO design values and Phase 02 adaptations
- Sources: [official hospital homepage](https://www.riochildrenshospital.com/), [loaded hospital stylesheet](https://www.riochildrenshospital.com/_next/static/css/e072ac6141bb3bde.css), and [original logo](https://www.riochildrenshospital.com/assets/shared/riologov2.png). Inspected CSS and computed styles in Chrome. The [layout reference](https://prenatal-yoga-landingpage.vercel.app/) places its first form to the right of the headline on desktop. The campaign uses this arrangement with its own content, imagery, and styling.
- Official blues: `#303573`, deep `#23275a`, soft `#edeff8`. Pinks: `#fd70a1`, deep `#e84e86`, soft `#ffeaf2`. Base `#ffffff`, ink `#1a1a22`, muted `#5b5f70`. Footer uses deep blue. Phase 02 uses an adapted `#777b94` solid outline for input contrast.
- Body is Montserrat at 16 px, weight 400 and line height 1.6. Hospital headings declare Proxima Nova, Mulish, then Montserrat, at weight 800 and line height 1.1. Chrome loaded Montserrat and Mulish. A licensed Proxima Nova webfont was not supplied, so the campaign ships Montserrat and Mulish locally and retains the heading fallback order. Reference measured at a 1280 px viewport: hero heading 54.4 px, section heading 42 px, hero text 19 px, nav 13 px at weight 600, button 13 px at weight 700 and 999 px radius.
- Campaign heading sizes: hero about 41–74 px and 1.02 line height, section headings 32–51 px and 1.1 line height, and form heading about 26–35 px. Body 16 px. Navigation 14.5 px and weight 600. Buttons 14 px and weight 700, 999 px radius. Container 1240 px, gutters 18–40 px, section padding 56–104 px, and 22 px image and form corners. Hospital CSS uses 1200–1240 px containers and section padding up to 120 px. Phase 02 uses its own composition and adapts spacing for the registration form.
- Photography: [Margazhikolam by Durgha B](https://commons.wikimedia.org/wiki/File:Margazhikolam.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). [Women drawing a Kolam by McKay Savage](https://commons.wikimedia.org/wiki/File:India_-_Sights_%26_Culture_-_Women_drawing_an_intricate_kolam_outside_the_Mylapore_Temple_(2278407131).jpg), [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). [Pulli Kolam by Ramdhaya](https://commons.wikimedia.org/wiki/File:Pulli_Kolam.jpg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Converted to WebP, with the second and third images resized. Credits appear in the footer. These are cultural reference photographs. The paired submission examples await appropriate photographs of one named Kolam and its maker.

## Phase 02 redesign

Use the provided mockup for composition. Apply the verified RIO logo and typography and use navy for CTAs, headings and functional controls. Reserve soft pink for low-emphasis surfaces. The hero uses a full-width courtyard image with the campaign and facts at left. Its responsive crop applies a moderate zoom and slight rightward shift so the Kolam remains prominent on the right without exposing excess empty floor; the existing left readability gradient and hero dimensions remain unchanged. All registration CTAs target the closing section. About and eligibility share a desktop row. Participation uses four steps in a row. Pair photo requirements with rules and prizes with weekly winners. Use a navy schedule band, responsive accordion grid, full closing registration section and a compact footer.

Frame the existing artwork so the Kolam fills the right side on desktop and tablet, with minimal floor beyond its outer edge. Keep the full motif visible in the stacked mobile image and retain the existing soft gradient behind overlaid text.

The closing section contains the only registration form. The page-local draft provider keeps first-time and returning drafts separate. Reloading clears both drafts. The form keeps required indicators, local preview, replacement, removal and validation. Production and returning submission remain disabled. The opt-in first-time form saves synthetic participant details locally and keeps photos optional and browser-only. After HTTP 201 with the participant ID, replace the form with a branded confirmation, focus its heading and show the ID with a reminder to retain it. The ID wraps on narrow screens.

Artwork: `frontend/public/images/margazhi-courtyard.webp` (1672 × 941, 247 KB) was generated with built-in ImageGen and optimized to WebP. It is decorative and credited as generated artwork. The About and closing sections retain the licensed McKay Savage and Ramdhaya photos and their credits. The original licensed Margazhikolam photo remains in the asset folder. Client-provided paired example photos are still pending.

ImageGen prompt:

> Use case: photorealistic-natural. Produce a wide landscape photograph-like decorative website hero background only, no web layout. A quiet traditional Tamil Nadu courtyard in Margazhi, modest weathered terracotta and natural charcoal-gray stone underfoot, a large authentic brightly colored geometric floral Kolam hand drawn with subtly grainy powder and crisp white borders, natural soft daylight and dark carved wooden doorway and low green foliage in the soft-focus background. The complete main pattern sits low, around the horizontal center (50–60% across), with the most compelling petal detail there so a left-side pale text overlay and right-side registration card can leave the middle visible. Some warm powder colors such as terracotta, indigo, turmeric, white and natural foliage; realistic muted scene with color isolated to the Kolam. Eye-level tilted slightly toward the floor. No people, faces, limbs, human figures, deities, words, watermark, logo, branding, borders, collage, mockup, glowing effects or artificial-looking rendering. One coherent horizontal image.

## Phase 05 admin preview

The standalone admin preview follows the supplied dashboard and gallery references for hierarchy and workflow. It uses the original logo, locally bundled Mulish and Montserrat, navy `#303573` and `#23275A`, lavender `#EDEFF8`, white `#FFFFFF` and restrained pink `#FD70A1`. The gallery uses four columns at desktop widths, two on tablets and one on narrow phones. Keep the dashboard chart, licensed sample photos and judging states tied to the typed fixture data. Use an accessible sidebar, keyboard-operable drawer and dialogs, visible focus and labeled controls. Sample photo pairs are illustrative and credited on the login, gallery and entry pages.

### Integrated admin workspace

The integrated routes retain the shell and styles and use protected API data. Show measurable database totals and explicit unavailable review metrics. Keep private photos lazy-loaded and refresh their authorized links on failure. Loading, empty and error states never substitute fictional participants or sample entry photos. Licensed decorative photography remains on sign-in. Review inputs, rankings and winner selection stay pending.


## 2026-12-04 — Private registration and members

Keep the existing landing page layout. Display three competition weeks and ages 18 through 60 inclusive. The protected demo checks mobile first, reveals the existing registration fields for a new participant, and requires a private returning code before displaying an existing participant's chances. Show 2, 1 or 0 chances for the active week, including a clear zero-state and the next-week instruction. The existing admin members view shows the actual registered profile, completed history, and weekly counts. The gallery opens on the active week by default and offers explicit historical browsing.


## 2026-12-04 — Registration correction for the laptop demo

The complete approved form appears before lookup. The dedicated check buttons are removed. Show the +91 default, automatic lookup progress, active week and remaining chances where authorized. After an existing mobile is identified, request the private returning code. The final submission control reflects required fields, photo validity, authorization and the weekly limit. The admin and public landing layouts remain unchanged.


## 2026-12-04 — Registration validation feedback

When mobile and round checks succeed, show any remaining profile, consent or photo validation issues beside Submit Entry. The private returning code remains required when an existing participant is identified. Use the actual form values for client profile validation and submission, including values entered through browser autofill.


## 2026-12-05 — Validate when Submit Entry is clicked

Keep Submit Entry clickable while the form is being filled or an entry is unavailable. On click, show each field's error beside its control and show the applicable closed-round or weekly-limit message. Disable the button only during a registration or upload request. Retain the existing protected workflow and design.

## 2026-12-05 — Verified typography for the judging workflow

Chromium inspected the [official hospital site](https://www.riochildrenshospital.com/) at 1280 px and 390 px. Both widths loaded Montserrat and Mulish. The declared heading stack is Proxima Nova, Mulish, Montserrat and sans-serif. Headings use weight 800 and line-height 1.1. Desktop/mobile hero headings were 54.4/34 px, section headings 42/28 px, and hero body text 19/18 px at weight 400 with 32.3/28.8 px line-height. Hero heading letter spacing was −1.904 px on desktop and normal on mobile, and hero paragraph top margins were 24/22 px. Section titles were centered and hero content was start-aligned. Admin and judge pages use the verified family fallback, weights and line-height. Their established dashboard heading sizes, alignment, spacing and colours preserve the approved admin design. The campaign layout is unchanged.
