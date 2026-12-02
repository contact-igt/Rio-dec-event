# Testing plan

> Planning reference only. Future requirements and technical designs are not implementation approval. See [[20-Approval-Gates]]. Only landing page UI is currently authorized.

Unit: minimum age boundary 17/18; upper-bound tests only if the proposed cap is approved; field validation; round boundary; image invalid/oversized/blurred; scoring range; ranking tie policy.
Integration: first and repeat verified submission; two allowed, third blocked; concurrent requests cannot exceed two; next round independent; upload failure no false success; retries no duplicate entries; admin auth and role denial; private URL expiry; week gallery filter; AI failure and retry; complete run ranking; winner override outside shortlist; publication idempotency; PDF correct name/template (including Tamil); notification failure retry without duplicates.
Security: unauthorized object/participant access, OTP abuse, malicious file, secrets, public PII. Load test agreed peak concurrent uploads, gallery pagination and weekly worker throughput. POC metrics in [[10-AI-Integration]]. Test backup restore, staging end-to-end, mobile browsers. Record actual evidence, not assumed pass.

## Phase 02 and permanent quality checks
Run lint, TypeScript, and a production build. In a browser, verify desktop, tablet, and mobile layout, hero artwork and closing form placement, keyboard and focus behavior, navigation, labels, contrast, validation, local selection/preview/removal/replacement, repeat entry, FAQ, winner tabs and empty states, placeholders, missing assets, broken links, and overflow. Verify that data and photos stay local and submission cannot take place. Check licensed images and verified brand values. Log the actual commands, results and any checks unavailable. Apply the relevant code quality, accessibility, and scope checks to each later approved phase.
