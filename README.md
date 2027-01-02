# 🌟 SkillBridge

Peer-to-peer AI learning platform — real-time doubt resolution, AI tutoring,
mentorship, productivity coaching, and gamification.

> **Full architecture reference:** [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)

## 📦 Monorepo layout

```
skillsbridge/
├── frontend/          # Next.js 16 app (React 19, TypeScript) — deployable on Vercel
│   ├── src/           #   app (pages + BFF API routes), components, features, lib, store
│   ├── public/        #   static assets + service worker (sw.js)
│   ├── package.json   #   frontend dependencies + build/dev scripts
│   ├── vercel.json    #   cron schedule (session reminders)
│   └── README.md      #   app features, demo credentials, judging guide
├── backend/           # Firebase config & CLI tooling — NOT deployed to Vercel
│   ├── config/        #   firebase.json, firestore.rules, firestore.indexes.json
│   ├── scripts/       #   seed tooling (demo + mentor admin seeds), VAPID generator
│   ├── package.json   #   backend deps (firebase-admin, tsx) + seed scripts
│   └── README.md      #   Firebase data model + "what lives in which region" map
├── vercel.json        #   rootDirectory: "frontend" → Vercel deploys the app with no setting changes
├── docs/              # Architecture documentation
└── PROJECT_OVERVIEW.md
```

## 🚀 Quick start

**1. Frontend (the app)**

```bash
cd frontend
npm install          # or npm ci
npm run dev          # http://localhost:3000  (needs .env.local — see .env.example)
```

**2. Backend (Firebase + seeds)** — see [`backend/README.md`](./backend/README.md)

```bash
cd backend
npm install
npm run seed:mentors   # emulator-first mentor/student seed
```

## ☁️ Deployment

| Surface | Where | How |
|---|---|---|
| **App + API routes** | Vercel | Auto — the root [`vercel.json`](./vercel.json) sets `rootDirectory` to `frontend/`, so deploys build the app with **no dashboard change needed** |
| **Vercel cron** | `frontend/vercel.json` | Daily `00:00 UTC` → `GET /api/cron/session-reminders` |
| **Firestore rules/indexes** | Firebase | `firebase deploy --only firestore` from `backend/` |
| **Auth / Storage** | Firebase | Configured in Firebase console / `backend/config/firebase.json` |

## 📖 Docs

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — module map, data flows, API reference
- [`backend/README.md`](./backend/README.md) — Firestore data model + region map
- [`frontend/README.md`](./frontend/README.md) — app features, demo accounts, test guide
- [`PROJECT_OVERVIEW.md`](./PROJECT_OVERVIEW.md) — product overview

**Live demo:** https://skillsbridge-jet.vercel.app/
## Security follow-up (2027-01-01, draft only)
- Next.js 16.2.3 is within affected ranges of maintainer advisories such as [GHSA-2464-fhr4-w9xw](https://github.com/advisories/GHSA-2464-fhr4-w9xw), [GHSA-673q-mjm6-r5xr](https://github.com/advisories/GHSA-673q-mjm6-r5xr) and [GHSA-4f2j-f7g9-g3gf](https://github.com/vercel/next.js/security/advisories/GHSA-4f2j-f7g9-g3gf). Updated Next and its matching ESLint config to pinned stable same-major 16.5.3; resolved lock uses sharp 0.35.6 and postcss 8.5.23. Actual application exploitability was not tested. Full unsuppressed npm audit did not finish: initial frontend attempts exited 137 with no JSON, serialized 1536 MB heap retry stalled during metadata processing and was stopped after over 2.5 minutes, and the backend audit was interrupted while resources were constrained. No vulnerability count or audit-clean claim; remaining transitive/backend findings still require a complete audit. No forced package changes or scripts were run.
- Session-reminder cron now rejects missing, blank, short, and known placeholder CRON_SECRET before importing providers; existing explicit authorization requires a server-side random secret of at least 32 characters and an exact Bearer token compared with timingSafeEqual. No reminder functionality is enabled or tested; the real-provider authorization/delivery path, source-of-truth booking data and notification controls must be reviewed before activation. Checkout/Firebase authentication remain unchanged from their previous hold. Do not deploy this draft or set real secrets to test.
- Verification: exact locked frontend install, 7 local tests (6 previous payment safety + 1 multi-case negative cron with zero observed fetch calls), final TypeScript check and Next 16.5.3 webpack production build passed (32/32 static pages, API routes dynamic), using dummy Firebase config pointing at example.invalid and local mock fonts; CRON_SECRET unset. No real provider, auth account, payment, push/reminder, client data or deployment involved. This is not an end-to-end test of hosted services or real fonts. No production-ready claim.
