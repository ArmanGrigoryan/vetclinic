# PROJECT_STATUS – 046 De Linde (Veterinary Appointment System)

**Status:** complete except the limitations below.

## Links
- Repo: https://github.com/ArmanGrigoryan/vetclinic (branch `main`)
- Live demo: https://vetclinic-psi.vercel.app (Vercel Hobby + Neon free Postgres)
- Demo logins (fake, password `demo1234`): `owner@vetclinic.demo`, `staff@vetclinic.demo`; appointment page `/en/appointment/demo-appointment-token`

## Architecture
VisitType (surgery / vaccination / emergency flags) / Vet + VetSpecies / Room (surgery) / WorkDay / TimeOff / Customer / Pet (last vaccination) / Appointment (price and duration snapshot) plus the shell (User, Message, ActivityLog). Pure rules in `src/lib/rules.ts` (species match, vet and room choice, 15-minute grid with break and cleaning buffer, notice time with an emergency exception, daily emergency reserve, vaccination gap and recall states, holidays with computed Easter, Brussels time with DST, 30-day window, 12-hour cancel window); `src/lib/vet.ts` is the service layer (availability needing a vet for the species and a room together, per-day lock plus re-check, status-guarded updates, vaccination recording inside the completion transaction, admin guards). Database: two exclusion constraints (per vet, per room) on the booked time plus buffer, and CHECKs.

## Verified (actually run)
- `npx vitest run`: 24 passed (13 rules; 11 integration: species and room availability, surgery room, price snapshot and pet record, vet and room clashes, 6 racers → 1, validation and limits, emergency reserve, emergencies and cancel rules, vaccination gap and recording, status races, admin guards).
- Playwright e2e locally: 6 passed (languages, SEO files, JSON-LD, noindex appointment pages; values kept on an error then book and cancel; species picks the vet, dental takes the surgery room, emergencies today only; three visitors one time; 12-hour cancel rule, emergencies and staff closing; vaccination recall list, roles and admin guards).
- Playwright e2e against the production URL: 6 passed.
- `npm run build`, `npx tsc --noEmit`, `npx eslint src prisma e2e` clean; `node scripts/check-i18n.mjs` ok (225 keys per language). axe-core: 0 violations on /en /nl /fr, services, team, book (English and Dutch), contact, login, privacy and the private appointment page.

## Known limitations
- No emails, payments or rescheduling; one vet and one room per visit; one location. The emergency reserve is a capacity rule, not triage.
- Lighthouse not run. Demo and production share one Neon database; `npx prisma db seed` resets it.
