# De Linde – veterinary appointments (Ghent)

A demo veterinary clinic in three languages with real online booking. Each vet treats certain species, dental care needs the surgery room, every vet keeps an hour a day free for emergencies, and vaccinations are recorded on the animal's record.

The clinic, prices and people are fictional. No emails are sent. Not for real emergencies.

## Features

**Public site (EN / NL / FR)**
- Home, visit types with duration and price, vets with the species they treat and their weekly hours, contact form, privacy page (placeholder).
- **Booking:** pick a visit type, the animal's species and a day. Free times need a vet who treats that species **and** a suitable room at the same time, on a 15-minute grid, with a 10-minute cleaning buffer after each patient. At least an hour of notice, up to 30 days ahead; closed on Belgian public holidays.
- **Surgery room:** dental care needs it; ordinary visits use an ordinary room and only take the surgery room when nothing else is free.
- **Emergency reserve:** each vet's day has 60 minutes that regular visits can never use. Emergency visits can, need no notice, and can only be booked for today.
- **Vaccinations:** at least 30 calendar days after the animal's last vaccination and after any vaccination already booked for it.
- **Private appointment page** (noindex): animal, vet and room, visit, duration, price and a cancel button that works up to 12 hours before (never for emergencies).
- The sitemap lists public pages only; appointment links, admin and login are noindex and excluded.

**Admin (`/{lang}/admin`, roles OWNER and STAFF)**
- Dashboard (patients today, upcoming, emergencies today, takings this month), appointments per day with Completed / No-show / Cancel, vaccination recall list (overdue, never vaccinated, due within 30 days, valid), messages inbox.
- Owner only: vets (species, weekly hours with break, time off), rooms (surgery flag), visit types (three languages, minutes in steps of 5, price, surgery / vaccination / emergency flags), activity log.

## Rules (tested)
- **No double booking:** two database exclusion constraints, one per vet and one per room, on the booked time plus the cleaning buffer; a per-day lock and a re-check inside it. Six owners racing for one time: exactly one wins. With two vets, two of three visitors win and the third is told the time was just taken.
- Price and duration are fixed from the visit type on the server and stored on the appointment, so later price changes never rewrite history.
- Completing a vaccination records its date on the animal in the same transaction as the status change, and never moves the date back; a no-show or an ordinary visit records nothing. Two staff clicks on one appointment cannot both win.
- A vet or room with upcoming appointments cannot be hidden; a vet cannot stop treating a species while one is booked; the surgery room cannot become ordinary while a surgery visit is booked there; working days cannot shrink and time off cannot cover appointments.
- Times are real instants in Brussels time (summer/winter safe).

## Stack
Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL + Prisma 7 · Auth.js v5 · Zod · Vitest · Playwright. Domain code: `src/lib/rules.ts` (pure) and `src/lib/vet.ts` (service). Dictionaries are generated from `scripts/dictionary.py`.

## Run locally
```bash
npm install
cp .env.example .env        # fill in DATABASE_URL, DIRECT_URL, AUTH_SECRET
npx prisma migrate deploy
npx prisma db seed          # demo data; also resets it (dates relative to today)
npm run dev
```
Demo logins (fake, password `demo1234`): `owner@vetclinic.demo`, `staff@vetclinic.demo`. Demo appointment page: `/en/appointment/demo-appointment-token`.

## Tests
```bash
npx vitest run              # 13 rule unit tests + 11 integration tests (use the configured database)
npm run build && npx playwright test
BASE_URL=https://your-deployment.vercel.app npx playwright test
node scripts/check-i18n.mjs
```

## Deploy
Vercel (Hobby) + Neon (free Postgres). Set `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST=true`, `NEXT_PUBLIC_SITE_URL`.

## Limitations
No emails or payments (you pay at the clinic), no rescheduling (cancel and book again), one vet and one room per visit, one location. Emergency bookings are a demo of capacity planning, not medical triage.
