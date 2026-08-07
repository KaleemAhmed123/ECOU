# Ecou

**One voice, echoed to every grower nearby.**

A voice-first matching and dispatch platform for Romanian agriculture. A buyer
speaks what they need; the platform understands it, finds the producers who can
supply it, and texts them — in seconds, with no account on either side.

*Ecou* is Romanian for *echo*: one voice carries out across a region, and
everyone who can answer hears it.

> Requirements live in [`docs/SRS_doc.md`](docs/SRS_doc.md), which is the source
> of truth. Every deliberate difference between it and this build is recorded in
> [`docs/DEVIATIONS.md`](docs/DEVIATIONS.md).

---

## How it works

```
  Buyer taps the mic
        |
        v
  MediaRecorder captures audio
        |
        v
  Gemini native audio  ->  transcript
        |
        v
  Grounded extraction  ->  { product_id, quantity, unit, location_id, phone }
        |                   ids come from the catalog, never invented
        v
  Deterministic validation + unit conversion  (kg, quintal, lada, lb ...)
        |
        +--> missing a required field? spoken follow-up, max 2 rounds
        |
        v
  Confirmation screen  ->  editable, pre-filled, buyer taps Send
        |
        v
  Match: same county, widening to adjacent counties if thin
        |
        v
  SMS dispatch to every matched producer  ->  logged, capped, auditable
```

The buyer confirms before anything sends. Speech recognition is never trusted
to dispatch on its own — an SMS costs money and cannot be recalled.

---

## Stack

| Layer | Choice |
|---|---|
| Frontend + API | Next.js 16 (App Router, route handlers), React 19, Tailwind 4 |
| Database | PostgreSQL via Supabase, Prisma 7 with the `pg` driver adapter |
| Speech + extraction | Google Gemini (native audio) |
| Speech output | Browser `SpeechSynthesis` — no API, no cost |
| SMS | Twilio, behind a provider interface with a mock driver |
| Hosting | Vercel |

---

## Setup

```bash
npm install
cp .env.example .env      # then fill in the values below
npm run db:push           # create the schema
npm run db:seed           # 42 counties, 42 cities, 61 products, 132 producers
npm run dev
```

### Required environment

| Variable | Where to get it |
|---|---|
| `DATABASE_URL` | Supabase → Settings → Database → the **pooled** connection string. The app runs on this. |
| `DIRECT_URL` | Same page, the **direct** connection. Schema pushes need it — the pooler cannot run DDL. |
| `GEMINI_API_KEY` | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) — free tier is enough |
| `GEMINI_MODEL` | Defaults to `gemini-3.5-flash`. See the note below before changing it. |
| `ADMIN_PASSWORD` | Anything. Gates `/admin`. |

### Optional — for a live demo

| Variable | Effect |
|---|---|
| `SMS_PROVIDER` | `mock` (default, logs only) · `twilio` (all real) · `hybrid` (real to your phone, mock for the rest) |
| `DEMO_PHONE_NUMBER` | Seeds a producer carrying this number in **every** demo city, so whatever is asked for on stage, this handset buzzes |
| `TWILIO_*` | Account SID, auth token, from-number |

Setting `DEMO_PHONE_NUMBER` requires a reseed — the demo producer is created by
the seed, not at runtime. The number is stored exactly as written, so it does
not have to be Romanian.

> **Before relying on live SMS to an Indian (+91) number:** send one real test
> message early. India's TRAI/DLT rules mean A2P traffic from an international
> Twilio long code is routinely filtered by Indian carriers, and it fails
> *silently* — Twilio reports the message accepted and it never arrives. If that
> happens, Twilio's WhatsApp sandbox reaches India reliably and sits behind the
> same `SmsProvider` interface.

---

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Development server |
| `npm run db:push` | Push schema to the database |
| `npm run db:seed` | Seed reference and demo data (deterministic — re-runs produce identical data) |
| `npm run db:reset` | Wipe, re-push, re-seed |
| `npm run db:studio` | Prisma Studio — browse the data |
| `npm test` | Unit tests |

---

## Layout

```
prisma/
  schema.prisma       models + the request state machine
  data/geography.ts   42 counties, adjacency edges, 42 cities
  data/products.ts    60 products, Romanian aliases, seasons, imported flags
  seed.ts             deterministic seeding
src/lib/
  prisma.ts           client (driver adapter, pooled connection)
  catalog.ts          the rows the model is allowed to choose from, cached
  extract.ts          audio -> structured request, in one Gemini call
  validation.ts       what is missing, and what to ask about it out loud
  matching.ts         same county, widening to neighbours
  requests.ts         the BuyerRequest state machine
  units.ts            unit conversion — deterministic, never the LLM's job
  phone.ts            Romanian phone normalization + WhatsApp links
  audio.ts            recording -> 16 kHz mono WAV (browser)
  speech.ts           spoken questions, gated on onend (browser)
  sms/                provider interface: mock, twilio, hybrid
src/app/api/
  voice/              audio in, structured request out
  preview/            who would be texted, before sending
  dispatch/           the irreversible one
src/components/
  voice-search.tsx    the record -> ask -> confirm state machine
  confirm-form.tsx    editable confirmation + live match count
docs/
  SRS_doc.md          source of truth
  DEVIATIONS.md       every deliberate departure from it, with reasons
```

## Notes for whoever picks this up

- **Prisma 7** moved connection URLs out of `schema.prisma` into
  `prisma.config.ts`, and the seed command out of `package.json`. Most tutorials
  online still show the Prisma 5/6 layout. There is also no implicit datasource
  any more: a bare `new PrismaClient()` throws, and every client needs a driver
  adapter.
- **The Gemini model is pinned deliberately.** `gemini-2.5-flash` now returns a
  404 for newly issued API keys even though it still appears in the model list.
  Of what remains, `gemini-3.5-flash` answers this prompt in about 1.7s against
  `gemini-3.6-flash`'s 6.6s — the difference is thinking, which the Gemini 3.x
  line will not let you disable and which buys nothing on a reading task. An
  alias like `gemini-flash-latest` would move underneath you between the build
  and the demo.
- **The seed guarantees coverage, on purpose.** Staples are weighted onto most
  growers and a final pass makes sure every county carries every staple. Without
  it, uniform sampling left most product/county pairs empty and the flagship
  query matched nobody.
- **Unit conversion and phone parsing are deterministic and tested.** The model
  extracts what was *said*; arithmetic and validation happen in code, where they
  can be verified.
- **Quantity is never a search filter.** It is payload for the SMS. Filtering
  producers by available stock is how you end up with an empty result set in
  front of a client.
- This is a proof of concept. [`docs/DEVIATIONS.md`](docs/DEVIATIONS.md) lists
  what production would still need — GDPR consent handling and SMS opt-out
  chief among them.
