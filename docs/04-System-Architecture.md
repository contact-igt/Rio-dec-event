# System architecture

> Planning reference only. Future requirements and technical designs are not implementation approval. See [[20-Approval-Gates]]. Only landing page UI is currently authorized.

```mermaid
flowchart TD
 A[Landing page] --> B[Express API]
 C[Private admin UI] --> B
 B --> D[PostgreSQL via Prisma]
 B --> E[Private object storage]
 B --> Q[Redis queue]
 S[Scheduler] --> Q
 Q --> W[Background worker]
 W --> E
 W --> D
 W --> F[AI detection and vision APIs]
 W --> G[PDF and notification services]
 C --> H[Human winner approval]
 H --> B
 B --> I[Public approved results]
```
Upload using authorized short-lived storage URLs or bounded server streaming; finalize only after server verifies both objects. Persist jobs and reconcile missed jobs; workers retry idempotently. Frontend never holds privileged credentials. Separate dev/staging/prod environments.
