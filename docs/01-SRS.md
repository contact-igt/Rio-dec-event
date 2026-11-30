# Software requirements specification — draft

> Planning reference only. Future requirements and technical designs are not implementation approval. See [[20-Approval-Gates]]. Only landing page UI is currently authorized.

## Scope
Single responsive landing page with branding, prizes, rules, schedule, registration/upload, weekly results and terms. No participant dashboard.
## Functional requirements
- FR01: Register once: name, father/husband name, age, WhatsApp number, optional email, area/locality, full address, consent. All listed fields except email are required. Contact verification method pending; generate participant ID. Returning users verify and upload without refilling details.
- FR02: Two Kolam entries per participant per week; two photos per entry (Kolam with the participant's name written below the Kolam, participant beside same Kolam). Generate entry ID, store details and private photos, confirm successful submission.
- FR03: Validate minimum age 18 (proposed maximum 60 pending), fields, round dates, entry limit, image type/size/integrity/quality. Allow correction. Screen duplicates and suspected AI images; uncertain cases flagged, not automatically disqualified.
- FR04: Private admin/judge gallery by week; current week default, historical weeks available. Click image to view uploader details, both photos, IDs, date, quality/duplicate/AI suspicion, AI score and comments, manual score/comment and winner controls. All saved entries accessible, not only shortlist.
- FR05: At weekly close evaluate eligible main photos using approved rubric, save scores, rank best to worst, recommend top 10 distinct participants (best entry per participant proposed). Preserve both entries. Judges may select any eligible entry.
- FR06: Authorized human approves winners; landing page automatically displays approved name, participant ID, Kolam, approved locality, prize and week. Preserve past results.
- FR07: Generate PDF using client template; securely deliver certificate link and winner notification via approved WhatsApp/email. Participation certificates pending approval. Track retries.
## Nonfunctional requirements
Secure access and private storage, mobile usability, paginated gallery, durable background processing, retries, audit logs, backups, privacy and load testing. AI outage must not block core competition. Test AI against real and synthetic samples before production. See [[14-Testing-Plan]].
