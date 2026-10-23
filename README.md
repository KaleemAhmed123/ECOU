# Ecou

**Voice-first agricultural dispatch — where multimodal AI listens, deterministic policy grounds, topological graph matching routes, and carrier telephony reaches farmers in seconds.**

When a commercial buyer or restaurant in Romania needs produce (e.g., 500 kg of Jonathan apples in Cluj), Ecou lets them speak naturally in Romanian or English. Native audio multimodal AI parses the request, grounds it strictly against the database catalog to eliminate hallucination, asks spoken follow-up questions if details are missing, and alerts nearby local growers over SMS and WhatsApp — with zero app install and zero account creation required on either side.

<p>
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-16%20App%20Router-black?logo=next.js&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white">
  <img alt="Gemini" src="https://img.shields.io/badge/Gemini-Native%20Audio%20Multimodal-4285F4?logo=google&logoColor=white">
  <img alt="Prisma" src="https://img.shields.io/badge/Prisma-7%20Driver%20Adapter-2D3748?logo=prisma&logoColor=white">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-Supabase%20Pooled-4169E1?logo=postgresql&logoColor=white">
  <img alt="WhatsApp" src="https://img.shields.io/badge/Meta%20WhatsApp-Cloud%20API-25D366?logo=whatsapp&logoColor=white">
  <img alt="Twilio" src="https://img.shields.io/badge/Twilio-SMS%20Failover-F22F46?logo=twilio&logoColor=white">
  <img alt="Tailwind" src="https://img.shields.io/badge/Tailwind-v4-06B6D4?logo=tailwindcss&logoColor=white">
  <img alt="Tests" src="https://img.shields.io/badge/Tests-80%20passing-success">
</p>

> **Live** — Deployed on Vercel with pooled PostgreSQL on Supabase. Full multimodal pipeline (Browser Audio → Gemini Native Audio → Deterministic Grounding → Spoken Clarification → Topological Graph Matching → WhatsApp/SMS Dispatch) firing end-to-end, with real messages verified on real handsets.

---

## 🎥 Demo

https://github.com/user-attachments/assets/705c75a7-6138-42de-89fe-3b00c030750c

> **The full loop:** Buyer speaks a request in Romanian or English → Gemini native audio extracts structured parameters → deterministic catalog grounding eliminates hallucination → spoken follow-up resolves missing quantities → confirmation screen gates dispatch → 42-county topological graph matches local growers → farmer's phone buzzes with an actionable SMS/WhatsApp alert in seconds.

---

## What it does

- **Listens** to natural speech in Romanian or English via browser `MediaRecorder` converted to 16 kHz mono PCM.
- **Extracts** structured intent in a single Gemini native-audio call — zero speech-to-text pipeline transcription error accumulation.
- **Grounds** strictly against database catalog rows: product and location IDs come from PostgreSQL, never hallucinated by the model.
- **Clarifies** missing information out loud: speaks follow-up questions in the buyer's language (maximum 2 rounds) via Web Speech API.
- **Validates** deterministically: unit conversions (`kg`, `quintal`, `ladă`, `sac`, `lb`) and Romanian phone normalization handled in verified code, not LLM arithmetic.
- **Dispatches** safely: buyer confirmation card, local HMAC-signed spam gate, county adjacency graph matching, and GSM-7 ASCII-folded SMS/WhatsApp alerts.

---

## The one idea (and why it matters for AI)

> **The AI proposes. Deterministic policy decides. The buyer confirms. SMS/WhatsApp is the dispatch plane.**

The clever part (the LLM) is **fenced in** by the safe part (deterministic domain code + human gate). That fence is what makes an AI system trustworthy enough to touch real farmers, real phone networks, and real money — the **authority ladder**:

```
LEVEL 1 — DETERMINISTIC AUTHORITY   Can this legally and technically happen?
                                    catalog grounding · unit arithmetic · phone parsing · county adjacency · rate limits · HMAC spam gate

LEVEL 2 — MULTIMODAL AI             What was spoken? Which product matches? What details are missing? How to phrase the follow-up?

LEVEL 3 — HUMAN GATE                The buyer reviews the pre-filled dispatch card and taps "Send".
                                    Speech recognition is NEVER trusted to trigger dispatch autonomously — 
                                    an SMS costs money and cannot be recalled from a carrier network.
```

The LLM **never mutates database state**. It emits candidate parameters only. Every parameter is validated against the catalog cache before reaching the confirmation UI.

---

## Architecture — 7 layers, each earning its place

```
BUYER  (Mobile / Desktop Browser · Voice Mic or Public Directory)
  │  ▲  taps mic / speaks Romanian or English
  ▼  │
BROWSER MEDIARECORDER  (16 kHz mono WAV capture)  ·  Next.js 16 Route Handlers
  │                                                  │
  ▼                                                  ▼
GEMINI NATIVE AUDIO (Multimodal API)       PUBLIC DIRECTORY (/directory)
  │  (detects language + extracts schema)            │  (SSR, zero client JS,
  ▼                                                  │   SEO-indexed catalog)
DETERMINISTIC GROUNDING ENGINE                       │
  │  (matches catalog IDs, runs unit arithmetic)     │
  ▼                                                  │
SPOKEN CLARIFICATION LOOP ◀──────────────────────────┤
  │  (browser SpeechSynthesis in buyer's language)   │
  ▼                                                  │
CONFIRMATION SCREEN ◀────────────────────────────────┘
  │  (editable pre-filled card + local HMAC arithmetic CAPTCHA)
  ▼
SPATIAL GRAPH MATCHER
  │  (42 Romanian counties · topological adjacency ring search)
  ▼
TELEPHONY DISPATCH SEAM
  │  (Meta WhatsApp Cloud API direct · Twilio failover · Mock driver)
  ▼
FARMER HANDSET  (SMS / WhatsApp alert in Romanian · direct call-back link)
```

| # | Layer | Tech | Why it's here |
|---|---|---|---|
| 1 | **Intake & Audio** | Browser `MediaRecorder` + Web Audio API | Records and converts buyer voice to 16 kHz mono WAV directly in browser memory — zero audio upload storage bloat. |
| 2 | **Multimodal Extraction** | Google Gemini 3.5 Flash (`gemini-3.5-flash`) | Processes audio natively. Bypasses error-prone two-step STT → LLM cascades and returns structured JSON in ~1.7s. |
| 3 | **Deterministic Grounding** | TypeScript + Cached DB Taxonomy | Maps raw speech to verified catalog rows (`productId`, `locationId`). Prevents hallucinated products or fake Romanian towns. |
| 4 | **Clarification Loop** | Web Speech API (`SpeechSynthesis`) | Interactive spoken dialogue. If the buyer omits a quantity, it speaks back in their exact language: *"Câte kilograme doriți?"*. |
| 5 | **Dispatch Authority** | HMAC-SHA256 Spam Gate + Next.js Server Actions | Stateless, zero-dependency arithmetic challenge protecting `/api/dispatch` from bot scraping without external CAPTCHA latency. |
| 6 | **Spatial Graph Routing** | Custom Topological Adjacency Matrix | 42-county bidirectional graph. Matches growers in the buyer's county, widening to border counties if local supply is thin. |
| 7 | **Telephony & Carrier Plane** | Meta WhatsApp Cloud API + Twilio | Dual-provider driver with GSM-7 diacritic folding. Guarantees 1-segment message billing and reliable message delivery. |

---

## Telephony & Carrier Cost Engineering

SMS delivery over carrier networks is governed by strict character encoding constraints. A naive implementation sends UTF-8 / UCS-2 text, which rapidly destroys margins.

### 1. GSM-7 vs. UCS-2 Diacritic Folding (66% Cost Savings)
- **The Problem:** Standard SMS uses **GSM 7-bit** encoding (160 characters per billing segment). Romanian diacritics (`ă`, `ș`, `ț`, `î`, `â`) do not exist in the basic GSM table. A single diacritic forces the carrier to downgrade the entire message to **UCS-2 (16-bit)**, dropping segment capacity to **70 characters**.
- **The Cost Impact:** A 140-character dispatch containing the word *"lângă"* bills as **3 SMS segments** instead of **1**.
- **The Engineering Fix:** Outbound SMS bodies pass through an ASCII folding pipeline (`lângă` → `langa`). The message remains completely legible to native Romanian farmers while cutting carrier costs by **66%**.

```
Original:  "Cerere: 500 kg mere lângă Cluj. Contact: 0722..." (UCS-2: 3 billed segments 💸)
Optimized: "Cerere: 500 kg mere langa Cluj. Contact: 0722..." (GSM-7: 1 billed segment  ✅)
```

### 2. Carrier Reality: Twilio Trial Traps vs. Direct Meta WhatsApp
- **Twilio Trial Limitations:** A Twilio trial account cannot send unapproved message bodies. SMS rejects non-templated text, and WhatsApp returns `ContentSid Required` errors even inside active 24-hour windows.
- **Production Solution:** Ecou integrates directly with **Meta's WhatsApp Cloud API** as its primary live channel. It delivers free-form conversational alerts to registered test handsets with zero business verification delays and zero carrier filtering.

---

## Spatial Graph Matching (Zero Dead Ends)

Agricultural supply is regional, not coordinate-based. Point-radius geospatial queries fail in rural Romania due to mountain ranges and county transport corridors.

```
                  [ Maramureș ]
                       │
  [ Bihor ] ──── [ Cluj (Origin) ] ──── [ Bistrița-Năsăud ]
                       │
                   [ Alba ]
```

1. **Ring 0 (Local County):** Query farmers in the buyer's specific county (e.g., Cluj).
2. **Ring 1 (Topological Neighbors):** If matches are below threshold, expand across adjacent county edges defined in `prisma/data/geography.ts` (Bihor, Alba, Bistrița-Năsăud, Maramureș).
3. **Guaranteed Match Seeding:** The database seed deterministically weights crop staples (potatoes, onions, apples) across all 42 counties so flagship queries never hit an empty result page in front of a user.

---

## Security & Defensive Engineering

### 1. Next.js App Router: Layout Guard vs. Page Guard
In Next.js App Router, an admin layout that checks credentials and renders a login form **does not protect child page data**. Next.js executes child page components and runs database queries regardless of layout conditional rendering, serializing query results into the RSC payload.

```typescript
// ❌ VULNERABLE: Layout-only check
export default async function AdminLayout({ children }) {
  if (!isAdmin()) return <LoginForm />;
  return <>{children}</>; // Child page queries still executed on the server!
}

// ✅ SECURE (Ecou Pattern): Defense in Depth
// src/app/admin/producers/page.tsx
export default async function ProducersPage() {
  await redirectIfNotAdmin(); // Explicit page-level execution halt before ANY query
  const producers = await prisma.producer.findMany(...);
  return <ProducerTable data={producers} />;
}
```
Every admin route handler and Server Action independently validates the admin session cookie before executing database mutations.

### 2. Stateless HMAC Arithmetic CAPTCHA
To protect `/api/dispatch` against automated SMS bombing without adding third-party tracking scripts (like Google reCAPTCHA or Cloudflare Turnstile):
- The server generates an arithmetic challenge (e.g., `4 + 7`).
- A signed HMAC token is minted: `token = HMAC_SHA256(questionId + answer + timestamp, SECRET)`.
- The answer is **never transmitted to the client**. When submitted, the server recomputes the hash and invalidates the token in a spent-token replay cache.

---

## Tech Stack

| Layer | Choice | Technical Reason |
|---|---|---|
| **Framework** | Next.js 16 (App Router) | Server Components for zero-bundle directory catalog, Route Handlers for streaming audio intake, Server Actions for mutations. |
| **UI Engine** | React 19 + Tailwind CSS 4 | Native form actions, optimistic UI transitions, zero-runtime CSS engine. |
| **Database** | PostgreSQL via Supabase | Relational integrity for product taxonomies, county adjacency graphs, and auditable dispatch logs. |
| **ORM** | Prisma 7 (`@prisma/adapter-pg`) | Type-safe schema migrations using the modern driver adapter for connection-pooled serverless environments. |
| **Multimodal AI** | Google Gemini 3.5 Flash | Pinned model (`gemini-3.5-flash`). Evaluated at ~1.7s latency vs. 6.6s on Gemini 3.6 Flash (which incurs unskippable thinking overhead). |
| **Voice Synthesis** | Web Speech API | Client-side native speech synthesis. Zero third-party API latency and zero cost per spoken character. |
| **Telephony** | Meta WhatsApp Cloud API + Twilio | Multi-provider fallback abstraction supporting OTT WhatsApp and carrier SMS. |

---

## What's Real vs. Mocked (Honest Scope)

| Feature | Status | Verification Detail |
|---|---|---|
| **Gemini Native Audio Extraction** | **Real & Live** | Takes 16 kHz PCM audio input directly and extracts structured bilingual parameters in ~1.7s. |
| **42-County Topological Graph** | **Real & Live** | 42 counties and border adjacency matrices seeded and active in PostgreSQL. |
| **Deterministic Unit Engine** | **Real & Live** | Converts `kg`, `chintale`, `saci`, `lăzi` with boundary checks and 100% test coverage. |
| **Meta WhatsApp Cloud Dispatch** | **Real & Live** | Verified live on physical handsets (+91 and +40 numbers) on 2026-08-08 with logs in `SmsLog`. |
| **Admin Portal & Security** | **Real & Live** | Producer/product CRUD with page-level authorization guards and cookie signing. |
| **SMS Carrier Failover** | **Mock / Real** | Configurable via `SMS_PROVIDER`: `mock` for local logging, `meta-whatsapp` / `twilio` for production, `hybrid` for live demo testing. |
| **In-Memory Caches** | **POC Scope** | Rate limiters and spent challenge tokens use process-level `Map` (documented migration path to Redis for distributed clusters). |

---

## Project Structure

```
prisma/
  schema.prisma             # Data models + BuyerRequest state machine
  data/geography.ts         # 42 Romanian counties, adjacency graph, 42 capital cities
  data/products.ts          # 61 agricultural products, aliases, seasonality metadata
  seed.ts                   # Deterministic seeding with weighted county staple distribution
src/
  app/
    api/voice/              # Multimodal audio intake -> structured request
    api/preview/            # Dry-run match preview (who receives SMS before sending)
    api/dispatch/           # Rate-limited, HMAC-guarded SMS/WhatsApp dispatch
    directory/              # Public crop catalog (SSR, zero client JavaScript)
    admin/                  # Guarded administrative management dashboard
  components/
    voice-search.tsx        # Audio recorder -> conversational clarification state machine
    confirm-form.tsx        # Editable dispatch confirmation + live match counter
    challenge.tsx           # HMAC-signed arithmetic spam defense
  lib/
    catalog.ts              # In-memory cached taxonomy to bound LLM choices
    extract.ts              # Gemini multimodal audio extraction pipeline
    validation.ts           # Missing constraint detector + spoken question generator
    matching.ts             # Topological county adjacency ring matcher
    units.ts                # Deterministic agricultural unit conversions
    phone.ts                # Romanian E.164 phone normalization + WhatsApp deep-links
    challenge.ts            # HMAC-signed challenge generator and verifier
    sms/                    # Telephony abstraction: Mock, Twilio, WhatsApp Cloud
```

---

## Quickstart

### 1. Clone & Install
```bash
git clone https://github.com/your-username/ecou.git
cd ecou
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
```
Fill in the minimal required credentials:
```env
DATABASE_URL="postgres://...@aws-0-...pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgres://...@aws-0-...supabase.com:5432/postgres"
GEMINI_API_KEY="AIzaSy..."
ADMIN_PASSWORD="supersecretadmin"
```

### 3. Initialize Database
```bash
npm run db:push     # Push Prisma schema to Supabase
npm run db:seed     # Deterministically seed 42 counties, 61 products, 132 growers
```

### 4. Run & Test
```bash
npm run dev         # Starts local development server on http://localhost:3000
npm test            # Runs 80 domain logic, unit conversion, and security tests
```

---

## Engineering Deep Dive & Key Decisions

- **Why Gemini 3.5 Flash is Pinned:** `gemini-3.5-flash` answers extraction prompts in **~1.7s** compared to **6.6s** for Gemini 3.6 Flash. The 3.6 model introduces mandatory internal "thinking" tokens which provide zero quality gain for structured audio extraction while quadrupling latency.
- **Why Quantity is Never a Search Filter:** In agricultural wholesale, quantities are negotiation payloads, not database search exclusions. Filtering growers by hard inventory minimums creates false-negative zero-result states in front of commercial buyers.
- **Why Directory Has Zero Client JS:** The public directory at `/directory` is fully server-rendered. It delivers complete SEO indexing for all 61 Romanian crops across 42 counties with instantaneous First Contentful Paint (<300ms) on low-end rural mobile connections.

---

<sub>Ecou — A production-grade agricultural dispatch platform proving that AI reliability comes from strict deterministic boundaries, defensive security, and carrier-grade cost engineering.</sub>
