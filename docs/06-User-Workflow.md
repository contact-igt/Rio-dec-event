# User workflows

> See [[20-Approval-Gates]] for approved scope and current status.

## Local registration

The participant completes the existing form once. Local registration saves participant details and returns a public reference. After a confirmed insert, the form gives way to a confirmation with the returned ID and a reminder to retain it. Photos in this mode are optional browser previews. Manual frontend submission and PostgreSQL verification through pgAdmin passed.

## Proposed competition workflow

The following stages require separate approval.

```mermaid
flowchart TD
 A[Landing page] --> B{Registered?}
 B -->|No| C[Complete one-time registration]
 C --> D[Secure participant verification]
 B -->|Yes| D
 D --> E{Round open and weekly slot available?}
 E -->|No| G[Lock submission until the next round opens]
 G -->|Next round opens| E
 E -->|Yes| H[Separate weekly entry form with two mandatory photos]
 H --> I[Validate and finalize]
 I --> J[Confirmation with IDs]
 J --> E
 J --> K[Weekly admin gallery]
 K --> L[AI shortlist at round close]
 L --> M[Human review and approval]
 K --> M
 M --> N[Publish results]
 M --> O[Generate certificate and send secure link]
```
After secure verification, a returning participant uses the separate weekly form without re-entering registration details. Treat the public ID as a reference. Each participant can submit at most two entries per weekly round. Each entry requires one photo of the complete Kolam with the participant's name written below and one showing the participant beside the same Kolam. The server locks submissions when the two slots are used and makes two new slots available when the next round opens. The verification method and exact round dates are pending. See [[09-Competition-Rules]] and [[02-Client-Requirements]].


## 2026-12-04 — Protected fictional members workflow

Identify the participant by normalized mobile. A new participant sees two chances for the current week, submits the approved registration fields and two photos, then receives their participant and submission references, remaining chances, and a private returning code. A returning participant supplies the mobile and code and submits only the two photos. At zero chances, the interface blocks further entries. Two new chances become available when the next configured week opens. The returning code is for this protected fictional demo. Production ownership verification and recovery remain pending.


## 2026-12-04 — Indian mobile registration in the private demo

The full first-time form is visible and editable immediately. The WhatsApp field starts with +91 and accepts either a ten-digit Indian mobile number or the same number with +91. A valid edited number triggers an automatic lookup. New testers continue with the registration fields and both photos. An existing participant enters the private returning code and can submit without filling in the registration details again. The approved age range, consent, two photographs, three rounds and two completed entries per week remain in force.

## 2026-12-14 - Final-round allowance and sponsor marquee

### Staff and participant navigation

- Admin **Competitions → Use RIO 2026 schedule** inserts the editable draft values. **Final-round submission allowance** shows **One entry for the entire final round**.
- **Rankings → Round 1 / Round 2 / Round 3** lists all scored entries. Use **Select Top 10** or row **Shortlist / Remove**, then **Publish shortlist → Confirm & Publish**. Saved selection and publication are distinct states.
- **Dashboard → Weekly progress** shows the eligible and yet-to-submit totals plus reviews. **Rounds & Schedule → Exclusive final round** also shows eligibility, submission and review totals. **Gallery & Judging → Final round → View entry** opens the submission and both photographs.
- **Judges → Round assignments → Final round → Save required judges** assigns reviewers before scores start. Judge **Scoring → Final round → View entry → Finalize score** uses the four criteria. The Judge Gallery uses the same assigned-round filter.
- **Rankings → Final round → Select Top 10 → Publish shortlist → Confirm & Publish** selects and publishes finalists. **Winners → Assign First Prize / Assign Second Prize / Assign Third Prize → Save selection → Approve final winners → Confirm & publish winners → Confirm publication** publishes awards once eligible and the announcement window opens. **Published Winner Certificates → Download Certificate** downloads an authorized certificate.
- Participants open **Registered? Submit another Kolam**, enter their registered WhatsApp number and private returning code, and can include their Registration ID to verify the match. The final form appears only for an authenticated, eligible finalist with an unused allowance. After submission, the receipt confirms that the final-round entry is already submitted. **Participant Updates & Certificates** retains the results flow. Eligible published winners use **Download Final Certificate**.

## 2026-12-28 — Publish with reviewed unscored entries

- **Rankings → Round → Select Top N**, tick **All N unscored entries were reviewed and not selected.**, then **Publish shortlist → Confirm & Publish**. If the number changes, the tick clears and must be given again.
- To add a missed entry: **Prepare shortlist republication**, have the judge finalise its score, select again, tick again if entries remain unscored, and publish. The earlier shortlist stays public until then.
