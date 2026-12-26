# Design

Karbala Transport is an operations tool for one desk, used through the working day on a laptop and a phone.
Its look comes from two things the desk already owns: the Faiz-e-Husaini seal and the arabesque scroll band,
both drawn in maroon on white.

## Colour

| Token | Hex | Use |
| --- | --- | --- |
| maroon | `#7e2a33` | brand, primary actions, selection, the booked seal, the band |
| maroon-deep | `#5a1b23` | primary hover |
| maroon-soft / tint | `#f5e8e9` / `#fbf5f5` | selected tab, open rows, "Add vehicle" |
| ground / surface | `#faf8f8` / `#ffffff` | page / lists and panels |
| ink / ink-2 / ink-3 | `#2a1a1d` / `#5a484b` / `#7d6c6f` | text |
| line / line-2 | `#ece2e3` / `#dccdcf` | hairlines, field borders |
| money | `#7a5710` | IQD amounts only |
| arr / dep / atr / sub / pri | `#1b6b68` / `#2f5194` / `#5f6f17` / `#8a5413` / `#5b4a8f` | section marks (arrivals, departures, Atraf, sub-venue, private) |
| warn / ok / danger | `#9a5800` / `#1d6f47` / `#b3261e` | needs a flight time, synced, errors |
| wa | `#1c7c54` | WhatsApp actions |

## Type

Readex Pro (Google Fonts) for everything, Arabic and Latin, 300–700. Numerals are tabular. Day title 28px/600,
row titles 15.5px/600, body 15px, labels 12.5px/500. Times are set large (21px/600) with a small AM/PM.

## Layout

The app fills the whole window; nothing on a wide screen is left empty.

- **Rail** (deep maroon `#47131a`, 252px): the white seal, the sections with a white marker that glides to the
  active one, the NKERP / KRB - 25 sync card, the activity feed, language and price tools.
- **Day header** (maroon `#7e2a33`): the day in large type, live counts (jobs, needing vehicles, pax, booked IQD),
  the WhatsApp order, the date ribbon with a gliding white marker, a strip with one segment per job in time order
  (white booked, faint open, amber needs a flight time), and the band drifting underneath.
- **Board**: full-height lanes that scroll on their own (Day plan: arrivals, departures, Atraf/sub-venue/private;
  each section tab has its own lanes, including tours tables and "coming days").
- **Inspector** (27vw, 380–520px): the selected job (facts, time fix, tours, vehicles, editor), or the day summary
  with what still needs vehicles, drivers and a live WhatsApp preview. Under 1360px it becomes a drawer; under 640px
  a bottom sheet. Under 1080px the rail becomes a top bar and a bottom tab bar, and lanes stack.

## Shape and motion

Radii 10 / 12 / 15 (cards) / 18 (lanes). Every movement says where something came from, what changed or what is next, uses
transform and opacity, and is over in half a second unless it is the one focal moment. All of it lives in
`src/animations.css` (numbered) and `src/fx.tsx`.

- **Focal moment**: the run line on an airport job. The vehicles drive to where they should be by now.
- **Changes**: digits roll, a changed pax count bumps, vehicles drive in on a booked card and the seal stamps with an ink ring,
  petals fall once when the last trip of a day is booked, cards and follow-up rows glide to their new place.
- **Where**: lanes come from the side you moved to, sheets slide out the way they came (a phone drags them down), the needle
  marks now on the day strip, cards sink under the lane's edge.
- **What is next**: the light running round Next up, the shine on an order the driver has not seen, the light along the rail
  while a sync runs.
- **Answers**: a ripple under the press, ticks that draw themselves, the seat meter filling, a shake on a time that cannot be read.

A tab change blocks clicks while it runs, so it takes a fifth of a second. Reduced motion removes movement, delays and every
loop, and keeps state changes. Signatures appear on paper only.
