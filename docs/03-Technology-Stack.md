# Selected technology stack

> See [[20-Approval-Gates]] for approved scope and current status.

Development uses the existing Next.js/React/TypeScript/Tailwind frontend and a separate Node.js/Express/TypeScript backend with Prisma, local PostgreSQL 17 (`rio_kolam`) and planned private local files. Production targets are company Vercel, Amazon RDS PostgreSQL and private Amazon S3. The AWS SDK for JavaScript belongs to the future approved S3 integration.

Keep planned Sharp, SHA-256 and perceptual hashing, scheduled jobs, pdf-lib, GitHub and Obsidian. Sightengine or approved alternative, Gemini or OpenAI, BullMQ/Redis, approved messaging providers, authentication/OTP and backend hosting remain subject to confirmation.

PostgreSQL 17.12 is verified locally. The user reports AWS development infrastructure is ready in supervisor-approved temporary Sydney (`ap-southeast-2`), with EC2 on Ubuntu 24.04, private RDS PostgreSQL 17.12 and private S3. Mumbai (`ap-south-1`) remains the intended future region. The backend requires Node.js 24.11 or later on the 24 line. Verify both Prisma TLS paths on the Sydney host before applying the separately approved migration. See [[15-Deployment-Plan]].
