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

## Shape and motion

Radii 8 / 11 / 16. Lists are one bordered surface with hairline rows, never a stack of cards. Motion only answers
an action: rows open (0.3s ease-out), sheets slide in, the date moves, and a booked job gets the maroon seal
stamped on (0.7s). Reduced motion turns all of it off.

## Ornament

`Band` in `src/Panels.tsx` is the arabesque scroll redrawn as an SVG pattern (72×28 tile, scaled to the band's
height): under the header, at the top of side sheets and on the printed accounts sheet.
