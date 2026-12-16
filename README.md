# SQUAD OS

Free Fire squad operations, tournament tracking and player development workspace.

## Evolution continuation (read before Evolution work)

- [ChatGPT / developer handoff](docs/evolution/CHATGPT-HANDOFF.md) — mandatory instructions for a fresh chat to resume the next phase.
- [Evolution live status register](docs/evolution/STATUS.md) — phase-by-phase implementation, PRs, blockers and next actions.
- [Independent-delivery blueprint PR #176](https://github.com/parnav09/Free-fire-Squad-/pull/176) — independent phase delivery model (not merged at last status refresh).

Repository contributors and coding agents must follow [AGENTS.md](AGENTS.md).

## Current implementation

The production web app is deployed on Vercel and connected to the FF Squad Supabase project.

Implemented sections:
- Overview and team workspace
- Weekly tournament ledger (7 days × 6 match slots)
- Team training checklist and shared dated session notes
- Team roster and role assignment
- Player evaluations with five 0–10 categories, notes and improvement targets
- Individual drill assignments and completion tracking
- Analytics from the shared tournament ledger when signed in
- Email + password login and IGN + password login
- Signup with email OTP verification and resend flow

## Data and permissions

- Supabase Auth identifies users; team membership and role checks govern shared records.
- The browser uses only the Supabase URL and publishable key.
- IGN login resolves the IGN to an email inside the Supabase Edge Function; the service-role key remains server-side.
- Tournament writes are restricted to team owners/coaches; other members can view the shared ledger.
- Training logs, session notes, evaluations and assignments use team-scoped RLS.
- Assigned players can update only their task completion fields; owners/coaches can manage assignments.
- Local roster/match drafts and signed-out practice data remain browser-local.

## Not yet implemented

- IndexedDB offline-first queue and conflict-safe background sync
- PWA install/offline shell
- Full Supabase Realtime subscriptions; shared views load on sign-in/date/week changes and can be manually refreshed
- Automated browser-level end-to-end tests
- A global unique IGN rule; duplicate IGN values require email login

## Stack

- React + TypeScript + Vite
- Supabase Auth + PostgreSQL + Edge Functions
- Vercel production deployment

## Local setup

1. Install dependencies: npm install
2. Copy .env.example to .env.local
3. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
4. Run npm run dev

Never place a Supabase secret/service-role key in a VITE_* variable or browser code.

## Commands

- npm run dev — local development
- npm run typecheck — TypeScript validation
- npm run build — production build
- npm run preview — preview the production build

## Database migrations

Schema changes are applied to the connected FF Squad Supabase project through reviewed migrations. Keep migrations additive where possible and preserve existing team data.
