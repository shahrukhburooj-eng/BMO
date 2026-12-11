# Burooj Workspace

Custom Project Management, Task Management, Internal Department Request Portal, and Team Performance CRM built for the **Marketing & Media Department of Burooj Institute**.

## Tech Stack
- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, `@dnd-kit`
- **Backend & Database:** Supabase PostgreSQL (21+ normalized tables with Row Level Security), Supabase Auth (invite-only), Supabase Private Storage (signed URLs), Supabase Realtime
- **Notifications:** Pluggable engine supporting In-App Notifications, **Resend** Email, and optional **Meta WhatsApp Cloud API**
- **Hosting:** Vercel (with Vercel Cron for deadline & overdue reminders)

---

## 1. Supabase Setup & Database Migrations

1. Create a free or Pro project at [supabase.com](https://supabase.com).
2. In your Supabase Dashboard, open **SQL Editor** and execute the 3 migration files in exact order:
   1. `supabase/migrations/0001_initial_schema.sql` — All 21+ normalized tables, sequences (`BRJ-xxx`, `REQ-xxx`), indexes, and triggers.
   2. `supabase/migrations/0002_rls_policies.sql` — Helper `SECURITY DEFINER` permission functions, strict Row Level Security policies on every table, and the private `workspace-files` storage bucket.
   3. `supabase/migrations/0003_seed_defaults.sql` — Burooj Institute organization, 6 roles (`owner_admin`, `manager`, `social_media_executive`, `designer`, `video_editor`, `department_user`), departments, project categories, 7 task statuses, and initial Department Request Portal link.
   4. `supabase/migrations/0004_grants.sql` — Schema, table, sequence, and function privileges for Supabase `authenticated` and `service_role` roles.
3. In **Authentication → Providers → Email**, disable public sign-ups if desired (the app enforces invite-only onboarding via `/accept-invite`).

### Bootstrap Your First Owner / Admin Account
1. In **Supabase Dashboard → Authentication → Users → Add user**, create your Admin account with your email and password (enable **Auto Confirm User**).
2. Copy the created user's UUID and run this SQL once in **SQL Editor**:
```sql
INSERT INTO public.profiles (id, organization_id, role_id, full_name, email, designation, status)
SELECT
  '<YOUR_AUTH_USER_UUID>',
  o.id,
  r.id,
  'Burooj Admin',
  '<YOUR_ADMIN_EMAIL>',
  'Owner / Admin',
  'active'
FROM public.organizations o
JOIN public.roles r ON r.organization_id = o.id AND r.slug = 'owner_admin'
WHERE o.slug = 'burooj-institute';
```
Afterward, sign in at `/login` and invite your Marketing Manager, Social Media Executives, Designers, and Video Editors directly from **Team Members → Invite Member**.

---

## 2. Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials (never commit `.env.local`):

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_APP_URL` | Yes | `http://localhost:3000` locally or your Vercel domain in production |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase Public Anon Key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only Service Role Key (never prefixed with `NEXT_PUBLIC_`) |
| `RESEND_API_KEY` | Optional | API key from [resend.com](https://resend.com) for email notifications & invites |
| `RESEND_FROM_EMAIL` | Optional | Verified sender address in Resend |
| `WHATSAPP_ENABLED` | Optional | Set `true` to activate Meta WhatsApp Cloud API alerts |
| `WHATSAPP_PHONE_NUMBER_ID` | Optional | Meta WhatsApp Business Phone Number ID |
| `WHATSAPP_ACCESS_TOKEN` | Optional | Meta System User Permanent Access Token |
| `WHATSAPP_TEMPLATE_*` | Optional | Approved Meta template names (`burooj_task_assigned`, etc.) |
| `CRON_SECRET` | Prod | Secret bearer token protecting `/api/cron/reminders` |

---

## 3. Local Development

```bash
pnpm install
pnpm dev
```
Open [http://localhost:3000](http://localhost:3000).

---

## 4. Resend Email Setup
1. Sign up at [resend.com](https://resend.com) and verify your domain (`buroojinstitute.org`).
2. Create an API key and set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in `.env.local` and Vercel.

## 5. Meta WhatsApp Cloud API Setup (Optional)
1. Create a Meta Developer App with the **WhatsApp** product enabled.
2. Create and get Meta approval for message templates with 2 body parameters (`{{1}}` = title, `{{2}}` = summary):
   - `burooj_task_assigned`
   - `burooj_deadline_reminder`
   - `burooj_task_overdue`
3. Set `WHATSAPP_ENABLED=true`, `WHATSAPP_PHONE_NUMBER_ID`, and `WHATSAPP_ACCESS_TOKEN`.
4. Team members can enter their WhatsApp number and toggle WhatsApp alerts in **Settings**. If unconfigured, the app runs smoothly using In-App and Email notifications.

---

## 6. Vercel Deployment
1. Push the `burooj-workspace` directory to a GitHub/GitLab repository.
2. Import the repository in [vercel.com](https://vercel.com) (set **Root Directory** to `burooj-workspace` if using a monorepo).
3. Add all environment variables from `.env.example` under **Project Settings → Environment Variables**.
4. Deploy. `vercel.json` automatically configures a daily Cron Job hitting `/api/cron/reminders` at `04:00 UTC` (09:00 AM PKT) to send approaching deadline and overdue reminders.
