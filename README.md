# Karbala Transport

One place for the Karbala transport desk: every arrival, departure, Atraf, Najaf ↔ Karbala run and private
booking, the vehicles and drivers booked for each, Haji Ammar's prices, the WhatsApp vehicle order, and the
accounts sheet with voucher numbers, printed as a PDF. It replaces the NKERP screens and the KARBALA DAILY
BARNAMAJ sheet for this work.

**App:** https://karbala-transport.tmoosabhoy6.workers.dev
**Accounts sheet:** [Karbala Transport Accounts](https://docs.google.com/spreadsheets/d/1-HHW4iLVIX55a8f3SDUAV5uNMCE2hSlmuXT1wqbAr8I/edit)

## What runs every minute

1. **NKERP** (read only): Transport → Arrivals, Departures and Sub-venue transfers for the Karbala sub-venue.
   Today to two days ahead every minute, the rest of the next 10 days every 4–15 minutes, the past week every 6 hours.
2. **KRB - 25** (NEW Karbala Ziyarat Sheet, read only): each day's Atraf (column J Total) and Baghdad
   (column O Total) pax, with the tours listed under them. Pehli and Wadaa tours are read for the Tour program page only.
3. **Accounts sheet**: the `Accounts` tab (DATE, GROUP, TOUR ID, ROUTE, VEHICLE, PAX, QTY, PRICE, AMOUNT, NIDA,
   VOUCHER NO., IQD, USD) and the `Bookings` tab are rewritten whenever a booking changes.

Nothing is ever written to NKERP or to the ziyarat sheet.

## Flight checks and dispatch

- Open **Flight checks** on the Day or Airport tab to compare each flight against the desk time, including flights sharing a bus. Overnight flights appear on both the pickup day and flight day. The vehicle is booked only once. The number counts matched legs. Open any row to see its source and last successful check, edit the flight time, or clear an override. A difference on tomorrow’s board is also flagged today.
- The existing Worker checks today’s and tomorrow’s dispatches, including flights after midnight. It looks up only the public flight number. PlaneMapper supplies the upcoming timetable and backup estimates. Flight-Status supplies scheduled, estimated or actual times on the flight day for supported airlines. The queue checks up to four pages per minute across all users, normally every eight minutes for same-day status and every 30 minutes for schedules. Loading the board never waits for these pages.
- Until a vehicle is booked, automatic airport pickups follow the published **scheduled** time. Estimates and actuals are
  for flight checks only. With no verified schedule the desk uses its existing fallback. Manual pickup times still take priority.
- The first vehicle saved for an arrival or departure holds the flight times for every leg sharing that ride. This happens
  before **Mark as sent**. Later reports appear on the Day, Airport and Announcements screens. They do not change the
  driver order, bag deadline, planned flight, dispatch day or follow-up time. Check the airline before changing a pickup.
  A manual flight edit can recalculate the pickup. **Restore booked time** clears that edit. Removing the last vehicle
  releases the booking lock. Pre-existing active bookings keep the plan visible when the lock was introduced.
- Public listings can be missing, stale or incorrect. Confirm large changes with the airline and review driver messages separately. Cancellations and diversions are flagged for review without removing bookings.
- **Book all** previews the day’s open airport suggestions and Nida. Untick any exceptions before confirming. It skips past or unresolved trips, partial bookings, missing prices and arrivals with an existing return option. A changed booking stops the whole save. The desk still sends the order separately.
- **Separate vehicles & times** assigns whole tour IDs or part of an ID to another vehicle. Set the pickup and Ziyarat al-Amir per group. The two groups save together, with independent follow-up checks when times differ. Use individual edits for custom fares, returns and billed lines.
- **Najaf** includes **Add or move a tour** and a **Muraja · مرجع** switch for hired Haji Ammar coasters. The return uses the Najaf city return price. A blank price stays flagged until the desk enters a fare.
- **Changes only** copies additions and cancellations relative to the last driver order. **Mark as sent** records a message sent outside the app. Under **Images**, select just the departures that changed to redraw an update.

## Reading the totals

The day plan and the printed Daily sheet lead with passengers needing dispatch. When the **NKERP**
total differs, the breakdown shows the source count and explains the difference. The day's **Dispatch pax** counts
passenger movements across jobs, so a person taking two trips counts twice.

- Safwan passengers count in NKERP arrivals and departures. Their transport is external.
- Departures use the flight date for NKERP and the date vehicles leave Karbala for dispatch.
- **Add arrival flight / Add departure flight** (Day plan and Arrivals & departures) puts tour IDs on a flight NKERP does not show yet.
  Type the flight (NA when there is no flight number yet), its own date and the tour IDs. A tour already on another flight is moved from it, all its pax or part of them; one
  NKERP does not have is added with a typed group and pax. Totals then count the new flights. A move applies only while NKERP still
  shows the old row, and an added tour until NKERP has it, so a correction in NKERP takes over by itself. **Undo** is under the
  flight's tours. A flight with vehicles cannot lose its last tour until they are cancelled.
- Karbala → Najaf tours can change day with **Add or move a tour** on the Najaf tab. **Undo** is under the run's tours.
- The Sub-venue tab shows the day's Najaf → Karbala pax, counting only Transport = Yes.
- Sub-venue shows both directions in NKERP. Only Karbala → Najaf with Transport = Yes needs vehicles here.

The sync checks the list and row fields, confirms passenger or row count drops with a second read and
checks every tour against the grouped jobs before publishing. NKERP normally returns zero for its page
and row counters. A row NKERP repeats with every field equal counts once. A reported partial response or an unconfirmed full page is rejected. If a check fails,
the last good data stays visible with a warning. A dash means there is no verified total.
KRB - 25 keeps explicit totals, including zero. The desk flags differences from the listed tours.

## Scheduling rules (from the Barnamaj Transformer)

- Group names: Faiz-e-Husaini offices → `FH <PLACE>`; `Al …` keeps two words; everyone else the first word.
- Arrivals and departures are consolidated per flight (and airport): groups and tour IDs joined with `/`, pax summed.
- When NKERP times disagree and no public report matches, **needs a flight time** offers a Google search for that flight and date. A time typed here applies until a match arrives.
- Departures leave Karbala **6 hours** before a Baghdad flight and **4 hours** before a Najaf flight (7 and 5 for
  flights before 28/12/2026, and 4.5 for Najaf until 30/12/2026, so past days stay as they were worked), and sit on the
  day they leave Karbala (a 04:20 flight on the 2nd is a 22:20 departure on the 1st). A flight that still needs its
  time sits on the first day it could still leave. A manual correction that changes the dispatch day moves the vehicles with it.
- Sub-venue: Karbala → Najaf pax only (Transport = Yes). Najaf → Karbala is not part of this app.
- Safwan movements are handled externally and excluded from scheduling. Historical accounts remain intact.
- Each arriving flight has its own transport. Unbooked departures to the same airport within 30 minutes
  of the earliest flight travel together at its dispatch time, including across midnight. Split or
  recombine before saving.
- **Pickup time**: every job (arrival, departure, Atraf, Karbala → Najaf, Musayyab) has a pickup time field
  in its panel, and arrivals and departures also have one on the Daily sheet. A typed pickup replaces the
  worked-out time on the board, in the accounts and on the WhatsApp order, where it is written exactly as typed.
  One vehicle of a departure can leave at another time: **This vehicle leaves at** in the vehicle editor takes priority over the shared pickup.
- **Wrong leaving times**: a booked departure that leaves over 2 hours before its usual time, with no Ziyarat al-Amir and no note
  on the vehicle, or reaches the airport less than 2 hours before the flight with no note, is kept off the departure images and
  named in red there, on the WhatsApp order screen and on the booking (`oddTime` in `shared/airport.ts`).
- Airport passenger limits with full luggage are Bus 45 (50 before 31/12/2026), Coaster 28 18, Coaster 21 9, HiAce 7,
  Staria 5, Tahoe 4, Carnival 4, Tucson 3 and Taxi 3. The 55-seat bus takes 50 (55 before 31/12/2026) and is
  راكب ٥٥ on the Arabic order; the desk chooses it, the app never suggests it. The desk usually orders a taxi for one or two
  passengers (enter its fare by hand) and a Tucson for three. After each full bus, ten or more
  remaining passengers get another bus. Suggestions follow the selected tours or typed passenger
  count until the vehicle lines are edited. Smaller historical choices are flagged with their luggage limits.
- **مرجع** is optional on each departure vehicle line. New lines start one-way. Check Allow مرجع
  on the vehicle that will collect an arrival. Both bookings must match in airport, supplier and
  vehicle type. Each vehicle can serve one return, with up to five hours of waiting after the
  estimated drive from Karbala (2.5 hours to Baghdad, 1.5 hours to Najaf).
- A booked departure vehicle, one-way or not, any supplier, is suggested for an arrival of the same vehicle type that
  has no vehicle yet and lands while it can wait, at any hour and across midnight. The suggestion shows on both the
  departure and the arrival, each with the other's date. **Book as مرجع** books the arrival and allows the return in one save.
  It goes away once the arrival has its own vehicle.
- Before a departure is booked, suggestions follow the desk's night and morning orders: Baghdad pickups from 21:00
  to before midnight or 04:00 to before 08:00, Najaf pickups from 22:00 to before 11:00, waiting up to 4.5 hours.
  Taxi returns are manual. Suggestions never change the vehicles needed on either leg. A booked arrival has no
  return control and reads "Included in departure" when its hire is covered.
- When both bookings use automatic return pricing, the matched Haji Ammar vehicles incur one
  listed return fare on departure and zero hire on arrival. Nida remains separate on each leg.
  Unmatched units retain one-way pricing. Partial matches show an average unit price.
  Manual prices and older bookings do not opt into automatic return pricing.
- WhatsApp orders write a confirmed return once, on the departure line (ومرجع الساعة ...). Its arrival is not listed under
  الاستلام, which holds only the vehicles still to send; a note or Ziyarat al-Amir on that arrival goes in brackets after the
  return time. An overnight return is on the order of the day the vehicle leaves, with its date, and not on the next day's.
  Calculated times round down to the half hour except paired dispatches. Typed pickups stay exact.
  The layout follows the order the desk sent for 19/12/2026: a blank line between every vehicle, and the
  supplier's name only when the day's order covers more than one supplier.
  Taxis and Tucsons go in a second message with its own text, Copy and Open WhatsApp; everything else stays in the first.
  The message can be edited on the WhatsApp order screen before it is copied or sent. The edited wording is
  saved per message, day, language and driver, and stays until Rebuild from bookings is pressed; a note appears when
  the bookings have changed since the edit.
- **Announcements** (Images on mobile) uses the selected travel date. The tag window and Najaf luggage deadline are on
  the previous date. Check the times and boarding points before sharing. A separate bus stop splits the Najaf instructions
  by vehicle. These notice edits reset when leaving the view. Airport location edits still save to the booking.
  Choose the relevant notices, then share the selected images together where supported or save the numbered PNGs.
  Use **Copy summary** for the album or copy a caption for one image. For a correction, select only the affected flights, turn off unrelated notices
  and enable **Label airport update**. Baghdad and Karbala Atraaf are optional. Choose after-zikr or a fixed coaster time.
- **Airport** draws the day's booked airport departures as pictures to send to the groups: flight, groups and
  pax, the time it leaves Faiz or Al Emarah, vehicle and flight time, at the times on the WhatsApp order, two departures
  per picture at most. Bags are due one hour before the posted vehicle time, with a date if the deadline crosses midnight. A picture is never taller than 5:4, with the cards in two columns when needed, so a WhatsApp chat shows all of it
  without cutting the top and bottom. A flight on the next day has its date beside it; one without a settled time has no flight row. Arrivals,
  Atraf, sub-venue and private bookings are never on it. Departures without a vehicle are listed above the picture and
  left out. Buses leave from Al Emarah Hotel and other vehicles from Faiz, unless the desk picks the other one. TONIGHT is written from 18:00 on the day itself.
- **Who rides where** (Sub-venue tab) assigns each group to one boarding stop, including any vehicles already booked.
  It prefers a single vehicle per group and keeps tour IDs together where possible. Faiz has four coasters (21 seats)
  and a sub-venue bus takes 45 (50 before 29/12/2026), with nobody over. Keeping a group at one stop can
  require a larger hire. A plan the desk changed can be booked with a vehicle
  over its seats, a group at both stops or too many Faiz coasters; the screen only warns.
  Drafts stay on this browser by day. Refreshes keep vehicle and driver choices and adjust for changes to open tours.
  **Suggest again** discards the draft. Booking clears it after a successful save.
- **Cancel flight** (on any arrival or departure) takes the flight out of the counts, suggestions, Follow-up and images; it stays
  on the board struck through and can be undone. Vehicles already booked on it must be cancelled first. In a set of
  departures that leave together each flight is cancelled on its own. Nothing is written to NKERP.
- **Iraqi Airways arrivals into Najaf** (IA flights) are left out from 25/12/2026, all of them cancelled. NKERP's total still counts
  them as cancelled flights. One with vehicles booked stays on the board until those are cancelled. To bring them back, remove
  `grounded` in `shared/daily.ts`.
- **Najaf PDF** (inside Announcements) makes the KARBALA TO NAJAF sheet. **From bookings** gives one page per vehicle booked for the
  open day; press it again after a booking changes. Or it takes the pasted نزول نجف list, matches each group to that day's sub-venue tour IDs
  and keeps each group at one boarding stop. It uses up to four Faiz coasters and adds buses as needed. Vehicles without booked tour IDs, and the pasted list,
  are filled by the engine of the desk's Pax Grouper (`pack` in `shared/subvenue.ts`): a group is divided only when it is bigger than the vehicle
  or the seats leave no other way, and then by tour ID where it can be. Choose a coaster driver
  from the dropdown (remembered for the next list) or type a bus driver's name. **Split again** restores the automatic plan.
  Edit any page before downloading. The list and edits stay on the device, and nothing here changes bookings.
- **مع زيارة الامير** is a switch on each vehicle of an arrival or departure. It adds 30 USD per coaster and
  20 USD per bus (editable under Prices); any other vehicle takes a typed USD amount. The dinar fare is
  unchanged: the add-on is its own `ZIYARAT AL-AMIR` line in the accounts, in the USD column, with its own
  voucher, and the order line ends with `· مع زيارة الامير`.
- Select multiple vehicles before saving. Each gets its own quantity, supplier, price and Nida. Edit a
  vehicle to replace or cancel it. A shortfall reopens the job. A coaster seats 21 on Atraf and Najaf runs.

## Faiz vehicles

Choose Faiz vehicles in the driver field to book at zero hire cost. In Faiz vehicles, edit that booking
to record expenses, or add a standalone expense. Remove deletes the line; on a booked vehicle that also cancels the booking. Amounts are IQD per entry across the booked quantity.
The total includes petrol cash and card, meal, wash, parking, Dukhuliya, Mabeet, overtime, Arabana/puncture,
Nida, misc and taxi. Credit and balance are reference values. Accounts can show all, hired or Faiz only.
The Worker exports the breakdown to a new FAIZ VEHICLES tab in the app's accounts workbook.
No historical workbook import is required. Daily, Faiz and Accounts print with three signature spaces.

## Printing supplier vouchers

In Accounts, select **Vouchered hires**, set both dates and choose **Print PDF**. The ledger starts on page one.
Each charge shows its group, linked tour IDs, route, vehicle, quantity, price, total, voucher number and paper
line when recorded. Several bookings can share a paper line. Nida uses the linked booking's route and tour IDs
and shows its own unit rate. A direct link can use `#/accounts/YYYY-MM-DD/voucher` for one
day or `#/accounts/YYYY-MM-DD/voucher-YYYY-MM-DD` for a range.

The booking stores the supplier's unit price, line and optional billing date in `bill`. This keeps dispatch
tariffs and overnight pairing intact. For these bills only a listed Nida line or separately vouchered USD
charge counts. Clearing the voucher restores the ordinary booking calculation. An `accountExclusion` records
why a booking stays in the day plan and Bookings sheet but is omitted from Accounts. A `voucher|new` charge
belongs to Accounts alone, with no passenger, tour or WhatsApp order.

## Working faster

- **Search** (`/` or Ctrl+K) finds a tour ID, flight, group, leader or day anywhere on the board and opens it.
  ← and → change the day, `T` returns to today, Escape closes a job. The browser's Back button closes a job, then goes
  back a day or a section, and the address of an open job can be shared.
- **Tour program** takes a tour ID and lists that tour's whole stay in Karbala by date: arrival, Pehli, Atraf, Baghdad, Wadaa, the
  runs from and to Najaf, and departure, each with its time and the vehicles booked for it. A step that is on the board opens there.
  It reads as far ahead as the board (10 days) and shows Karbala movements only, so a flight home from Najaf is not on it. The
  address of a program (`#/program//3879`) can be shared.
- **Next to book** under an open job moves to the day's next trip without vehicles.
- **Cancel vehicle** has no question first. **Undo** puts the booking back, voucher included.
- The **WhatsApp order** button turns white when the order changed after it was last copied or opened, for today and later
  days. The order screen lists the new lines and the lines that went.
- The run line on an airport job uses the drive estimates above and warns when the vehicles reach the airport less than
  2 hours before the flight.
- **Activity** (list icon) records bookings, changes and cancellations, and tours that are new, changed or gone in NKERP
  for today and tomorrow. It keeps the last 200 lines and shows 60.
- The voucher for a whole day fills only the lines without one.
- Changing a list price also changes earlier bookings priced from the list. Typed prices stay.
- A single failed sync is retried by itself. The red banner shows only when a source has not been read for 3 minutes.

## Where the data is saved

Everything the desk enters (bookings, Daily notes and pickups, typed flight times, edited and sent WhatsApp orders,
prices, vouchers, Faiz expenses) is saved in a Cloudflare Durable Object SQLite database that belongs to the Worker, not to the code.
Shipping a new version replaces the code only; the saved data stays. `npm run deploy` reads every booking before
and after the deploy and fails loudly if any is missing. Bookings are never deleted by age. NKERP and KRB - 25
rows older than 120 days are dropped, and each booking keeps its own copy of the group, tour IDs, pax and route
so the accounts stay right. The accounts workbook is a second copy of every booking.

## Prices

Haji Ammar's list (thousands of IQD per vehicle) fills the price for him; every other driver is priced on the
booking. Taxi and carnival follow his taxi list from trips on 24/12/2026; earlier trips keep the fares they
were booked at. The 55-seat bus (280,000) and Tahoe (155,000) are priced for Baghdad airport only; other routes
are typed on the booking. The list is editable in the app (sliders icon). Nida is 200,000 per bus and 180,000 per coaster, on by
default for buses and coasters on Baghdad airport trips and switchable on any line.

## Code

- `shared/`: catalog (vehicles, drivers, programs, prices), the Barnamaj logic, accounts rows and the WhatsApp order.
- `worker/`: Cloudflare Worker + Durable Object (SQLite state, the cron, the API), NKERP client, KRB - 25 reader,
  Google Sheets client and the accounts sheet writer.
- `src/`: the React web app (English / Arabic), built into one HTML file. The Worker serves its script at an address of its
  own per build, so browsers keep it, and an open tab offers to refresh when a newer build is live.
- Motion: [Motion](https://github.com/motiondivision/motion) (MIT) for lists, drag and exits. `src/animations.css` and
  `src/fx.tsx` hold the rest, after patterns from [Magic UI](https://github.com/magicuidesign/magicui) (MIT).

## Deploy

```bash
npm ci
npm run deploy
```

The build runs type checks and tests before bundling the app.

Secrets live on the Worker only: `NKERP_LOGIN_ID`, `NKERP_PASSWORD`, `GOOGLE_SERVICE_ACCOUNT_JSON` (that service
account must be an editor of the accounts sheet and a reader of the NEW Karbala Ziyarat Sheet). Change one with
`node scripts/deploy.mjs secret put NKERP_PASSWORD`.
