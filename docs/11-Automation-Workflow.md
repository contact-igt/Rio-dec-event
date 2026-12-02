# Automation

> See [[20-Approval-Gates]] for approved scope and current status.

Scheduler uses configured round dates, UTC storage and Asia/Kolkata display. Close round transactionally, enqueue unique ranking run, process eligible entries in bounded batches, retry transient failures, record failures and completeness. Next round opens independently. Rank deterministically using approved tie policy; recommend top 10 distinct participants if approved. Human approval transaction writes winner records and outbox events. Worker publishes approved results, generates PDF with pdf-lib and client templates, creates scoped download tokens, sends approved WhatsApp/email messages. Track failures and delivery callbacks, deduplicate events, retry with backoff, reconcile stuck jobs. No automatic winner approval. Certificate eligibility and messaging templates pending.

Future jobs use the same private storage abstraction as the API. Plan local files in development and Amazon S3 in production. Worker and Redis hosting remain pending.
