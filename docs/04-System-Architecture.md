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

The proposed Sydney deployment uses an EC2 loopback Express service, a narrowly configured HTTPS reverse proxy, private RDS reached through the VPC and private S3 authorized by the EC2 IAM role. Keep the private synthetic registration test on a separate, tunneled listener. See [[15-Deployment-Plan]] for gates, owners and commands. Local PostgreSQL remains the local development path.
