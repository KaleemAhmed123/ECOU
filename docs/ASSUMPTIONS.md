# The assumptions behind this build

The scope document we were given is short and high-level. It describes what the
platform should do, but it leaves a lot of the "how" open. To actually build
something you can watch work, we had to make a call on every one of those open
questions.

This is the list of those calls. None of them are set in stone. Each one is a
default we picked so the demo has something concrete to show, and any of them
can turn into a real requirement the moment you tell us what you'd rather have.
So when you see a choice below you don't like, that's fine. That's the point.
Tell us, and we change it.

## What the platform sells

The spec calls it a "fresh fruit" platform. We built it for all produce, not
just fruit: vegetables, grains and dairy are in there too, alongside 61 fruit
products. Our thinking was that a farmer with apples this month has cabbages
next month, and you probably don't want to turn that business away. If you'd
rather keep it fruit-only, that's a one-line change.

The trickier one is bananas. The spec's own example asks for "10 kg of bananas
in Timișoara," but no Romanian grower grows bananas, so on paper that search
should return nobody. To make the headline demo work, we split producers into
two kinds: growers, who sell what they grow, and distributors, who carry
imported things like bananas and citrus. Ask for bananas and you match a
distributor. Ask for plums and you match a grower down the road.

## Which languages it speaks

The spec asks specifically for a Romanian speech engine. We went bilingual
instead. You can run the whole thing in English or Romanian, the buyer can speak
either one, and the follow-up questions come back in whatever language they
actually spoke, not whatever the screen happens to be set to. The one thing
that's always Romanian is the text the farmer receives, because the farmer is
Romanian and it's their phone that buzzes. All the Romanian names, cities and
units are already in the data, so going Romanian-only later is a setting, not a
rebuild.

## How it finds nearby producers

The spec mentions PostGIS and spatial mapping, which is the right tool once you
have a GPS pin for every farm. We don't have those pins yet, and inventing them
would be fake precision. So for now the platform works off Romania's counties
and which ones border which. It searches the buyer's own county first, and if
that turns up thin, it widens out to the neighbouring counties. The day
producers come with real coordinates, this swaps out for proper radius search.

One related choice: we match on what the buyer wants and where they are, and
nothing else. We deliberately don't filter on how much stock a producer has on
hand, because that's the fastest way to end up staring at an empty result screen
in front of a room of people. The quantity the buyer asks for rides along in the
text message so the farmer knows the size of the order.

## What happens to the voice

The spec names Whisper or Google for the speech-to-text. We used Google's Gemini
instead, mostly because one call to it handles both jobs at once: it turns the
audio into text and pulls out the structured order in the same step, and the
free tier covers a demo. There's no separate hand-rolled language module. The
model is handed the exact list of products and places it's allowed to pick from,
and it either returns one of them or returns nothing. It never makes up a fruit
that isn't in the catalogue. The arithmetic, the unit conversions and the phone
number checks all happen in plain code afterward, where we can test them and
trust them, rather than leaving them to the model.

## The buyer confirms before anything sends

This is the one worth pausing on. Read literally, the spec goes straight from
"buyer speaks" to "text goes out," fully automatic. We didn't build it that way
on purpose. A text message costs money and can't be unsent, and speech
recognition gets things wrong. So after the buyer speaks, they land on a screen
showing exactly what we understood, they can fix any of it, and nothing goes
anywhere until they tap send. If you genuinely want hands-off dispatch, we can do
that, but we'd want to talk it through first.

A couple of smaller calls in the same area. When the buyer needs to leave a
number so the farmer can call them back, we take it as a typed field rather than
trusting spoken digits, because one misheard digit sends the farmer to a dead
line and nobody ever finds out why. And when the buyer leaves something out, the
platform asks out loud, but only twice, then moves on to the confirmation screen
so it never traps anyone in a loop.

## Who sees what

Buyers searching the directory see a producer's name, town, county and price per
kilo. They do not see the phone number. That number is the whole reason the
platform exists, so we don't hand it out in search results. The farmer gets the
buyer's number and decides whether to call. If you'd rather show numbers openly,
say so.

Admin is behind a single password for now, one login for whoever runs the
platform. From there they can add, edit and remove producers, their products and
their prices, and read the full log of every message the system has sent, down to
how many segments each one cost.

## Keeping the costs from running away

The spec asks for a CAPTCHA and a cap of three sends per IP address per hour.
We put the IP cap in, but honestly it's weak on its own: Romanian mobile networks
put thousands of people behind a single address, so that cap can lock out real
buyers while barely slowing a script. The thing that actually protects your bill
is a hard daily ceiling on total messages (200 out of the box) plus a per-visitor
limit. The CAPTCHA we included is a simple maths puzzle that runs locally with no
extra accounts to set up. It's a speed bump, not a lock. For a real launch you'd
want a proper CAPTCHA and a one-time code to the buyer's phone.

## How the messages actually go out

By default the platform only pretends to send, so you can click around without
spending anything. When you want real messages, we proved it end to end over
Meta's WhatsApp, and Twilio is wired up too. So the platform texts over WhatsApp
as well as plain SMS. The message itself is trimmed down to plain letters before
it goes, because a single accented character like the "â" in *lângă* triples the
cost of the message, and *langa* reads just fine on a farmer's screen.

For the demo there's a trick: you can set one phone number that gets seeded as a
producer in every demo town, so no matter what anyone asks for on stage, that one
handset in your pocket buzzes.

## The data you'll see

The seeded data isn't random. There are 42 counties, 42 towns and 132 producers,
and we made sure every county carries the everyday staples. If we'd sprinkled
products around at random, most county-and-fruit combinations would come up empty
and the demo would fall flat half the time. Prices are stored as plain decimals
per kilo, which is a shortcut fine for a demo; a real system would store them as
whole units of currency to avoid rounding oddities.

One thing we store but don't enforce: each product knows roughly which months
it's in season. Right now that's shown as a gentle heads-up on the confirmation
screen, not a hard rule that blocks the search. Easy to make it a rule if you
want.

## What we knowingly left for later

These aren't oversights. They're real work that a live launch needs and a demo
doesn't, and we're listing them so they come up in the room rather than three
weeks after you've signed off.

The big one is the law. Texting farmers who haven't asked to be texted needs a
recorded opt-in and a working "reply STOP to leave" keyword, and sending
someone's voice recording off to an outside model is personal data crossing a
border, which needs its own paperwork. Romania is in the EU, so this isn't
optional at launch, it just isn't part of a demo.

After that: verifying the buyer's number with a code so a mistyped or fake number
can't waste a farmer's time. Closing the loop, so the platform actually learns
whether a matched farmer had the stock and whether the deal happened, which is
the data that tells you if any of this works. And a warning from our own testing:
sending international text messages into some countries gets them quietly dropped
by the local carriers, who tell you the message was accepted when it never
arrived. That bites you testing from abroad, not in Romania, but it's the reason
we never treat "accepted" as "delivered." Only a phone ringing settles it.
