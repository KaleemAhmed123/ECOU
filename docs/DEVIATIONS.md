# Deviations from the SRS

`docs/SRS_doc.md` is the source of truth. Every difference between it and what
this POC builds is listed here, with the reason. Nothing deviates silently.

| # | SRS says | POC does | Why |
|---|----------|----------|-----|
| 1 | Romanian voice input, Romanian STT fine-tuning | English UI and English voice pipeline | **Client decision.** Romanian catalog aliases, Romanian city/county data and Romanian units (`ladă`) are retained, so switching the pipeline to Romanian later is a prompt change, not a rebuild. |
| 2 | "Fresh **fruit**" platform | All produce: fruit, vegetables, grains, dairy | **Client decision** — the platform is intended to be generic across the farming sector. Fruit remains the largest catalog category. |
| 3 | PostgreSQL **+ PostGIS**, spatial mapping | PostgreSQL with a county (județ) adjacency graph | Radius search needs geocoded producer coordinates, which no data source provides at POC stage. Without lat/lon, PostGIS would be string matching in a spatial wrapper. Adjacency gives graceful widening ("same county, then neighbours") with zero extra infrastructure. Swappable for PostGIS once producers have coordinates. |
| 4 | OpenAI Whisper API / Google Cloud STT | Google Gemini native audio | **Client decision**, driven by free-tier cost. One API covers both transcription and structured extraction instead of two. |
| 5 | Separate backend (Express / FastAPI) | Next.js route handlers | One deployable instead of two. No CORS config, one set of env vars, one Vercel deploy. No functional difference at this scale. |
| 6 | "NLP Data Extraction" as a distinct module | LLM structured output grounded in the catalog | Building a bespoke NLP pipeline for a POC is weeks of work for worse results. The model receives the product and location tables as enums and returns ids or `null` — which also removes any need for a fuzzy-matching layer. |
| 7 | CAPTCHA + rate limit (3 dispatches per IP per hour) | Per-session dispatch cap + global daily SMS ceiling | IP-based limits misfire badly on Romanian mobile networks (CGNAT shares one IP across thousands of users) and are trivially bypassed. CAPTCHA is deferred as it adds demo friction. **Production must add both**, plus buyer phone verification. |
| 8 | Fully automatic dispatch (Step 1 → Step 5) | Editable confirmation screen before dispatch | **Client decision**, and an important one: SMS is irreversible and costs money. Machine transcription must never dispatch unreviewed. |
| 9 | Real SMS via Twilio/Infobip | Provider abstraction — mock by default, real Twilio to one verified number | POC cost control. `SMS_PROVIDER=twilio` switches to live sending with no code change. |
| 10 | Catalog implies fruit grown locally | `Product.imported` + `Producer.type` (GROWER / DISTRIBUTOR) | The SRS's own example — "10 kg of bananas in Timișoara" — cannot be satisfied by a Romanian grower, as bananas are imported. Without this distinction the flagship demo query returns zero matches. |

## Out of scope for the POC (flagged, not built)

These are real requirements for production that the SRS does not currently
address. They are listed so they are visible in the client conversation rather
than discovered later.

- **GDPR / ePrivacy.** Unsolicited commercial SMS to producers requires a recorded
  opt-in and a working STOP keyword. Voice recordings are personal data, and
  sending audio to a third-party model is a cross-border transfer requiring a DPA
  and a privacy notice. Romania is in the EU; this is not optional at launch.
- **Producer consent and opt-out records.**
- **Buyer phone verification (OTP).** Currently the buyer's number is taken on
  trust, so a mistyped or malicious number sends farmers to a dead end.
- **Seasonality enforcement.** `Product.seasonMonths` is stored and shown as an
  advisory but is never a hard filter.
- **Closing the loop.** Nothing records whether a matched farmer actually had
  stock or whether a deal happened, so the platform has no conversion data.
