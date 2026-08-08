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

## Two ways in

The SRS offers the buyer a choice — "browse text catalog **OR** record a voice
message" — and both doors lead to the same confirmation screen.

```
  Buyer taps the mic                    Buyer browses /directory
        |                                       |
        v                                       |
  MediaRecorder captures audio                  |
        |                                       |
        v                                       |
  Gemini native audio  ->  transcript           |
        |   detects Romanian or English         |
        v                                       |
  Grounded extraction  ->  { product_id, quantity, unit, location_id, phone }
        |                   ids come from the catalog, never invented
        v                                       |
  Deterministic validation + unit conversion  (kg, quintal, lada, lb ...)
        |                                       |
        +--> missing something? spoken          |
        |    follow-up in the buyer's own       |
        |    language, max 2 rounds             |
        |                                       |
        v                                       v
  Confirmation screen  <------------------------+
        |   editable, pre-filled, spam challenge, buyer taps Send
        v
  Match: same county, widening to adjacent counties if thin
        |
        v
  SMS dispatch to every matched producer  ->  logged, capped, auditable
        |   written in Romanian — the recipient is a Romanian farm
        v
```

The buyer confirms before anything sends. Speech recognition is never trusted
to dispatch on its own — an SMS costs money and cannot be recalled.

---

## Languages

The interface is English and Romanian, switchable from the header. Three
separate decisions, and they are deliberately not the same one:

| What | Which language | Why |
|---|---|---|
| The interface | The visitor's choice, then `Accept-Language`, then `DEFAULT_LOCALE` | A cookie, not a URL prefix — a language switch mid-request must not throw away a half-filled form |
| The spoken follow-up questions | Whatever the **buyer actually spoke** | Someone browsing in English who speaks Romanian gets asked "În ce oraș să caut?" — the model reports the language and the server answers in it |
| The SMS | Romanian, always (`SMS_LOCALE` to override) | Producers are Romanian farms. The buyer's interface language is irrelevant to what lands on the farmer's lock screen |

Products carry both names (`name`, `nameRo`), and the extraction prompt is given
both, so "I need apples" and "am nevoie de mere" resolve to the same id. The SMS
body is stripped to plain ASCII on the way out: *lângă* costs three GSM segments,
*langa* costs one.

---

## Stack

| Layer | Choice |
|---|---|
| Frontend + API | Next.js 16 (App Router, route handlers), React 19, Tailwind 4 |
| Database | PostgreSQL via Supabase, Prisma 7 with the `pg` driver adapter |
| Speech + extraction | Google Gemini (native audio) |
| Speech output | Browser `SpeechSynthesis` — no API, no cost |
| SMS / WhatsApp | Meta WhatsApp Cloud API and Twilio, behind one provider interface with a mock driver |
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
| `SMS_PROVIDER` | `mock` (default, logs only) · `twilio` / `whatsapp` / `meta-whatsapp` (all real) · `hybrid` / `hybrid-whatsapp` / `hybrid-meta-whatsapp` (real to your phone, mock for the rest) |
| `DEMO_PHONE_NUMBER` | Seeds a producer carrying this number in **every** demo city, so whatever is asked for on stage, this handset buzzes |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` | Meta's Cloud API — **the free route, and the only one proven end to end.** See `.env.example` |
| `TWILIO_*` | Account SID, auth token, from-number. A Twilio *trial* cannot send a custom body on either channel; these need a funded account |
| `DEFAULT_LOCALE` | Interface language when the visitor has expressed no preference. `ro` by default |
| `SMS_LOCALE` | Language of the farmer's message. `ro` by default — set `en` only to demo to an audience that must read it |

### Optional — guardrails

| Variable | Default | Effect |
|---|---|---|
| `MAX_SMS_PER_DAY` | 200 | Hard ceiling across everyone. The one that actually bounds the bill |
| `MAX_DISPATCHES_PER_SESSION` | 5 | Per browser session |
| `MAX_DISPATCHES_PER_IP_PER_HOUR` | 3 | Per IP, as the SRS asks. Weak alone — Romanian mobile networks put many subscribers behind one address |
| `CAPTCHA_SECRET` | generated per process | Signs the arithmetic challenge on the confirmation screen |

Setting `DEMO_PHONE_NUMBER` requires a reseed — the demo producer is created by
the seed, not at runtime, and only in the eight `demo: true` cities. The number
is stored exactly as written, so it does not have to be Romanian. To ring a
handset in some *other* city, add one producer in `/admin` instead of reseeding.

> **Which provider actually works, tested rather than assumed.** A Twilio
> **trial** cannot send this app's message on any channel: SMS rejects anything
> that is not a canned Twilio template, and WhatsApp answers `ContentSid
> Required` even seconds into an open conversation window. Both are business
> rules, not credentials, and only money moves them.
>
> `meta-whatsapp` — Meta's Cloud API direct — is the free route, and the one
> proven end to end on 2026-08-08: the app's real body arrived on a +91 handset
> with `provider=meta-whatsapp` in `SmsLog`. It needs no business verification
> and costs nothing. Its two constraints are the recipient allow-list (5 numbers)
> and the 24-hour customer service window; `.env.example` explains both.
>
> India's TRAI/DLT regime is irrelevant on that route — it governs A2P SMS over
> carrier networks, and WhatsApp is OTT. It is very relevant to plain SMS, where
> an international long code is routinely filtered *silently*: the provider
> reports the message accepted and it never arrives. Never treat "accepted" as
> "delivered" on any channel; only a handset settles it.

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
  data/products.ts    61 products, both names, aliases, seasons, imported flags
  seed.ts             deterministic seeding
src/lib/
  prisma.ts           client (driver adapter, pooled connection)
  catalog.ts          the rows the model is allowed to choose from, cached
  extract.ts          audio -> structured request, in one Gemini call
  validation.ts       what is missing, and what to ask about it out loud
  matching.ts         same county, widening to neighbours
  directory.ts        the public catalogue: counts, price ranges, coverage
  requests.ts         the BuyerRequest state machine
  units.ts            unit conversion — deterministic, never the LLM's job
  phone.ts            Romanian phone normalization + WhatsApp links
  slug.ts             diacritic folding — "capsuni" must find "Căpșuni"
  challenge.ts        HMAC-signed spam gate; the answer is never in the token
  rate-limit.ts       per-IP hourly cap
  admin-auth.ts       password hashing for the admin cookie
  admin-guard.ts      isAdmin / redirectIfNotAdmin — every admin page calls one
  i18n/               en.ts, ro.ts, plural rules, locale detection
  audio.ts            recording -> 16 kHz mono WAV (browser)
  speech.ts           spoken questions, gated on onend (browser)
  sms/                provider interface: mock, twilio, hybrid
src/app/api/
  voice/              audio in, structured request out
  request/            a request that was never spoken — the catalogue path
  preview/            who would be texted, before sending
  challenge/          a fresh sum
  dispatch/           the irreversible one
src/app/directory/    the public catalogue, server-rendered, zero client JS
src/app/admin/        overview, producer CRUD, product CRUD, actions.ts
src/components/
  voice-search.tsx    the record -> ask -> confirm state machine
  confirm-form.tsx    editable confirmation + live match count
  challenge.tsx       the spam gate, minted server-side for the first paint
  admin/              forms, listings editor, tabs, delete guard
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
- **A layout guard is not a guard.** Next renders a page segment regardless of
  what the layout does with `children`, so an admin layout that swaps in a login
  form still runs the page's queries and serialises the results into the
  response. Every admin page calls `redirectIfNotAdmin()` before its first
  query, and every server action re-checks the cookie for itself — an action is
  a public endpoint, reachable without ever rendering the page that has the
  button.
- **The CAPTCHA is a speed bump, not an identity check.** A local HMAC-signed
  arithmetic challenge, so there are no third-party keys to provision before a
  demo and no request leaves the machine — and an attacker with an LLM solves it
  trivially. It raises the cost of scripting `/api/dispatch`; `MAX_SMS_PER_DAY`
  is what actually bounds the damage. Production wants a real provider.
- **The in-memory stores are per-process.** Rate-limit buckets, spent challenge
  tokens and the catalogue cache all live in a `Map`. Correct for the single
  instance a POC runs on; behind a load balancer each becomes N times looser.
  Each one says so at the top of its file.
- This is a proof of concept. [`docs/DEVIATIONS.md`](docs/DEVIATIONS.md) lists
  what production would still need — GDPR consent handling and SMS opt-out
  chief among them.
