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
