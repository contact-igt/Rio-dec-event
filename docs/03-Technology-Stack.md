# Selected technology stack

> Planning reference only. Future requirements and technical designs are not implementation approval. See [[20-Approval-Gates]]. Only landing page UI is currently authorized.

User selected: Next.js/React/TypeScript/Tailwind frontend; separate Node.js/Express/TypeScript backend; PostgreSQL on Supabase; Prisma ORM; Supabase Storage/Auth; Sharp; SHA-256/perceptual hashing; BullMQ/Redis; scheduled jobs; pdf-lib; GitHub; Obsidian.
Proposed external providers: Sightengine authenticity screening; Gemini OR OpenAI vision scoring (choose after POC); mobile OTP provider TBD; WhatsApp Business Cloud API; Resend email; Vercel frontend; Render OR Railway backend/worker. Company existing services, budget, supported versions and deployment approval pending.
Use one repository with frontend/ and backend/; worker in backend source, separate runtime process. Pin compatible versions at setup; do not invent version numbers. Prisma migrations are schema source of truth; backend authorizes all database operations. Supabase Auth tokens verified by backend, private buckets and scoped signed URLs. Do not assume Prisma enforces Supabase RLS automatically.
