# Assumptions, one line each

Every point is a default we picked, not a fact. All of them are adjustable.
Full reasoning is in [ASSUMPTIONS.md](ASSUMPTIONS.md).

**Scope**
1. All produce, not just fruit (veg, grains, dairy too). Fruit-only is a one-line change.
2. Producers split into growers and distributors, so "bananas in Timișoara" matches a distributor instead of returning nobody.

**Language**
3. Bilingual, not Romanian-only. Buyer speaks either language; follow-ups answer in the one they spoke.
4. The farmer's text message is always Romanian, whatever the screen is set to.

**Finding producers**
5. No GPS yet, so we match by county and its neighbours, not a radius. Swaps to real radius search once farms have coordinates.
6. We match on product and place only. Stock is never a filter, or the demo shows an empty screen.

**Voice**
7. Google Gemini for speech, not Whisper. One call does transcription and order extraction together.
8. The model only picks products from the real catalogue. It never invents one.
9. Maths, units and phone checks run in tested code, not the model.

**Sending**
10. Buyer sees a confirmation screen and taps send. Nothing goes out automatically. (The one to flag.)
11. Buyer's callback number is typed, not spoken, so a misheard digit can't send the farmer to a dead line.
12. If something's missing, the platform asks out loud, twice max, then moves on.

**Who sees what**
13. Buyers see name, town, county, price. Never the phone number.
14. Admin is one shared password. From there: add, edit, remove producers, prices and products, plus the full message log.

**Cost control**
15. The real guardrail is a hard daily message cap (200) plus a per-visitor limit.
16. The per-IP cap is in but weak on its own (Romanian mobile shares one IP across thousands).
17. The CAPTCHA is a local maths puzzle, a speed bump, not a real lock.

**Messages**
18. Mock by default (sends nothing). Real sending proven over Meta WhatsApp; Twilio also wired. Goes over WhatsApp and SMS.
19. Message is stripped to plain letters, since one accented character triples the cost.
20. Demo trick: set one phone number and it buzzes for any search on stage.

**Data**
21. Seeded on purpose: every county carries the staples, so headline searches always match.
22. Season months are shown as a hint, never a hard filter.

**Left for a real launch, not the demo**
23. GDPR: recorded opt-in, a working STOP keyword, paperwork for sending voice abroad. Not optional in the EU.
24. A one-time code to verify the buyer's number.
25. Tracking whether the deal actually happened.
26. International texts get dropped silently by some carriers, so "accepted" never means "delivered."
