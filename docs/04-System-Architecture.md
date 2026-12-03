# System architecture

> See [[20-Approval-Gates]] for approved scope and current status.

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

The local Express backend uses Prisma and PostgreSQL 17. Plan a storage adapter with put, stat, read and delete operations keyed by private object identifiers. Local files belong outside web roots and Git. Production uses RDS and private S3 with authorized short-lived access. The deployed landing page remains a preview.

The deployed Sydney EC2 Express service exposes health and readiness on `127.0.0.1:4000` and connects to private RDS through the VPC with certificate and hostname verification. EC2 IAM role access to private S3 was verified previously at the infrastructure level. A reverse proxy, a separate tunneled listener for synthetic registration testing, frontend API connectivity and application access to S3 require separate approval. See [[15-Deployment-Plan]]. Local PostgreSQL remains the local development path.
