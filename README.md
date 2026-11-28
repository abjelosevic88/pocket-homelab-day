<p align="center">
  <img src="web/public/favicon.svg" width="72" alt="">
</p>
<h1 align="center">Pocket Day</h1>
<p align="center">
  A journal that writes itself. One page per day: <b>your own words</b> on top, and underneath, what the other apps on your server already know about it — where you were, the photos you took, what played, what you watched, read, cooked and spent.<br>
  <b>One binary · one SQLite file · one volume.</b>
</p>
<p align="center">
  <a href="https://github.com/abjelosevic88/pocket-homelab-day/actions"><img src="https://github.com/abjelosevic88/pocket-homelab-day/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/abjelosevic88/pocket-homelab-day/pkgs/container/pocket-homelab-day"><img src="https://img.shields.io/badge/ghcr.io-amd64%20%7C%20arm64%20%7C%20armv7-blue" alt="image"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT"></a>
</p>

---

A self-hosted server already records your life in pieces: Dawarich has the route, Immich the photos, Maloja the songs, PinePods and Audiobookshelf what you listened to, Jellystat the episodes, Forgejo the commits, Nextcloud the tasks, Pocket Documents the letters, Pocket Money the receipts, the other Pocket apps the habits, books, trips and dinners. Nobody puts them on one page. Pocket Day does, and gives you one line a day to say what it meant.

- **Today, filled in.** Every 30 minutes today and yesterday are pulled from every connected app — and with Pocket Core, as soon as something happens in one of them, the day on screen updates by itself. Open the page in the evening and the day is already there: kilometres and stops, a photo grid, the listening and watching, the check-in, the book you finished, what you cooked and spent, the weather where you were.
- **One line, then more if you like.** A highlight, a free text, a mood from 😖 to 😄 and tags. Autosaves while you type.
- **Moments.** Short timestamped lines through the day — a win, a thank-you, an idea — from the page, a Siri Shortcut or Raycast.
- **Keep what mattered.** Star a photo, a song, a place, a transaction or a book and it sits at the top of the day.
- **Frozen in time.** Past days are fetched once and kept. The journal still reads when a source is gone or its data rotated away.
- **Memories.** The same date in earlier years shows on the day page and in the morning push.
- **Calendar, journal, year.** A month grid coloured by mood with photos/km/listens per day; a searchable journal; a year in review with month bars, moods by weekday, most played, most watched, books, places, trips and the days you starred.
- **AI, if you want it.** Add an OpenAI key and the day page drafts your entry from what the apps recorded, asks one specific question about the day, suggests a highlight, tags and mood, and takes dictation. Weeks, months and years get written up as stories, and you can ask the journal things like “when was I last at the lake?” and get an answer that links the days.
- **Two pushes a day.** An evening “How was today?” with the day's numbers (skipped once you wrote), a morning “On this day”. Apprise, ntfy or a webhook.

<p align="center"><img src="docs/screenshots/day.png" width="900" alt="A day: the day's numbers as pills, the entry with AI draft, suggest and dictation, a timeline of the day, and cards for photos, where, music, habits, money and cooking"></p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/calendar.png" alt="Calendar coloured by each day's photo, with month tiles, the year strip and a preview of the selected day"></td>
    <td width="50%"><img src="docs/screenshots/calendar-heatmap.png" alt="The same month as a podcast heatmap with listening time per day"></td>
  </tr>
  <tr>
    <td align="center"><sub>Calendar: every day behind its best photo, a preview without leaving the month.</sub></td>
    <td align="center"><sub>…or coloured by podcasts, audiobooks, commits, tasks, mood, distance, music, watching or spending.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/year.png" alt="Year in review: tiles, the AI story of the year, a heatmap of every day and month bars"></td>
    <td width="50%"><img src="docs/screenshots/journal.png" alt="Journal list with search, mood filter, tags and one-line summaries from every source"></td>
  </tr>
  <tr>
    <td align="center"><sub>Year: the story, every day as a heatmap, month bars, most played, money by category.</sub></td>
    <td align="center"><sub>Journal: search your words, filter by mood or tag.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/stories.png" alt="Stories: the week written up by the AI"></td>
    <td width="50%"><img src="docs/screenshots/sources.png" alt="Settings: one card per source with URL, key and connection test"></td>
  </tr>
  <tr>
    <td align="center"><sub>Stories: weeks, months and years written up from your days.</sub></td>
    <td align="center"><sub>Sources: connect what you run, test, backfill.</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/phone-day.png" width="260" alt="The day on a phone">&nbsp;&nbsp;
  <img src="docs/screenshots/phone-calendar.png" width="260" alt="The calendar on a phone">
</p>

## Sources

| Source | What lands on the day | Needs |
|---|---|---|
| **Dawarich** | distance, moving time, distance per mode, recognised stops | Pocket Core service, or URL + API key |
| **Immich** | photos and videos of the day as a thumbnail grid (proxied), places | Pocket Core service, or URL + API key |
| **Maloja** | listens, top artists, full track list | Pocket Core service, or URL |
| **Watched** | episodes and films watched, with minutes — from **Pocket Watch** (your Jellyfin history, through a Pocket Core link `watching:read`; the default with Core) or Jellystat (optionally one Jellyfin user), which also fills in while Pocket Watch's link is off | Pocket Core link, or a Pocket Core service, or URL + API key |
| **Pocket Money** | withdrawals with categories, totals per currency, read from its Firefly-compatible API; with Pocket Money's webhook a booking shows up within seconds (`MONEY_WEBHOOK_SECRET`) | Pocket Core link, or its `/firefly` URL + an API token (a Firefly III URL + personal access token works too) |
| **Pocket Habits** | habits done, tracker values, the journal line — and on a day with nothing written here, its journal *is* the entry | Pocket Core link, or URL + token |
| **Pocket Bookshelf** | books being read, started, finished | Pocket Core link, or URL + token |
| **Pocket Travel** | the trip the day fell in, and which day of it | Pocket Core link, or URL + token |
| **Pocket Kitchen** | what was cooked | Pocket Core link, or URL + token |
| **Pocket Garage** | fill-ups and service records | Pocket Core link, or URL + token |
| **Pocket Pets** | vet visits, vaccines, treatments, grooming and symptoms (“Luna at the vet: limping — Dr. Hodžić”), weighings (“Mici weighed 4.9 kg (−0.04)”) and birthdays, each linking back; food bought and care that was only due stay out | Pocket Core link (`pets:read`), or URL + token |
| **Pocket Parcels** | parcels delivered (“Delivered: Running shoes (Decathlon)”, with how long they took), sent, ordered, waiting at a pick-up point or in trouble, each linking back; parcels only expected that day show in the card, not the summary | Pocket Core link (`parcels:read`), or URL + token |
| **Pocket Sign** | documents sent for signing (“Sent for signing: NDA — Acme (to Ana Kovač)”), who signed them, what everyone finished signing and what you signed yourself, each linking back | Pocket Core link (`signing:read`), or URL + token |
| **Pocket Voice** | your voice memos of the day (“Voice memo at 08:12: Dentist, dry cleaning and photos for Amra (0:21) → 3 tasks, a calendar event”), a journal memo with what you said (“Voice journal at 21:40: A slow evening by the river with Amra (2:05)”) and the summary, each linking back to the memo; memos still being written out come in with the next pull. The same link writes out your dictation on the box (see AI) | Pocket Core link (`voice:read`, `voice:transcribe`), or URL + token |
| **Pocket Places** | where you went (“Dinner at Kibe Mahala with Ana, ★5, 68.00 BAM”, “Coffee at Kafeterija (48 min)”), what you planned for the day (“Planned: lunch at Željo”) and the places you saved, each linking back to the place | Pocket Core link (`places:read`), or URL + token |
| **Pocket Wallet** | your tickets and boarding passes for the day at their time — the concert, the match, the film (“Dubioza kolektiv at Zetra Olympic Hall”), the flight (“Flight OS 784 Sarajevo → Vienna, seat 14C”) — with gate and trip, past passes too, each linking back to the pass | Pocket Core link (`wallet:read`), or URL + token |
| **Pocket Fitness** | the workouts you finished (“Pull day (72 min, 15 sets, 2 records)”) at their time, each exercise with its sets in words (“Deadlift (Barbell) · 3 sets of 115 kg × 5”), records marked, and your notes, each linking back to the workout; the same session in Pocket Health is shown once on the timeline, and Pocket Health’s runs and rides stay in the Health card | Pocket Core link (`fitness:read`), or URL + token |
| **Pocket Nutrition** | what you ate: calories of your budget (“1,850 kcal of 2,300”), protein, carbs and fat, water of its goal, each meal with its foods (“Breakfast · oats, banana, coffee — 520 kcal”) and your note for the day, linking back to the day in Pocket Nutrition; a meal logged on the day is one line on the timeline at its first food | Pocket Core link (`nutrition:read`), or URL + token |
| **Pocket Blog** | what you wrote: the posts you published that day (“Published “Spring in Sarajevo” (1,240 words)”), each linking to the post and on the timeline when it went live, the drafts you began, and how many people read the blog and commented that day | Pocket Core link (`blog:read`), or URL + token |
| **Pocket Chat** | your chats: which conversations you were in and how busy they were (“Chatted in Family (8 messages), Weekend hikers (4)”), photos and voice messages, the plans people made (“plans: Friday 20:00 (Family)”, a plan for the day itself on the timeline at its time) and the cards shared from your other apps, each linking back to the conversation or the message; the words of the messages stay in the Chats card, the summary and the AI only hear where and when | Pocket Core link (`chat:read`), or URL + token |
| **Pocket Forms** | the answers to your forms: who answered which form and when (“2 answers: Ana Kovač to “Client brief”, Marko to “RSVP””), each with its first line and linking to the answer in your Pocket Forms inbox, on the timeline when it came in, and the forms you opened for answers that day; the whole answers stay in Pocket Forms | Pocket Core link (`forms:read`), or URL + token |
| **Pocket CRM** | your deals: the deals you added, won or lost (“Won: Online shop for cakes (Pekara Marić)”), the talks you had (“Call — Booking site”), the steps you ticked off and the next steps that were due (“3 next steps were due”), each linking to the deal and on the timeline at its time; the notes on a deal stay in Pocket CRM | Pocket Core link (`crm:read`), or URL + token |
| **Pocket League** | sport with friends: the games planned that day in your groups with your answer (“Tuesday Tennis at 20:00, TK Koševo (you’re in)”) and how many are in, and the results you played (“Won in Tuesday Tennis: Aleksandar beat Marko 6–4 6–3”), each linking to the game and on the timeline at the game’s time; the groups’ chat stays in Pocket League | Pocket Core link (`league:read`), or URL + token |
| **Pocket Tables** | your own small databases: the rows with a date on that day (“Ana Marić at 14:30 (Clients: Visit)”, “Logo for the bakery (Projects: Due)”), each with its table and which date it is, linking to the row and on the timeline when the date has a time; the rest of the row stays in Pocket Tables | Pocket Core link (`tables:read`), or URL + token |
| **Pocket Rentals** | the homes you rent out: the rent that came in (“Rent in: €650.00 (Flat 2 — Ana Marić)”), the leases that started or ended, repairs reported or done and the inspections that day, each linking to it in Pocket Rentals and on the timeline; today a small card with the rent late or due today and the urgent repairs. Your tenants’ details and the books stay in Pocket Rentals | Pocket Core link (`rentals:read`), or URL + token |
| **Pocket Trails** | the outdoors: the hikes, walks, runs and rides planned or done that day (“Hike: Trebević from Sarajevo (12.4 km · 980 m up · 4 h 30 min · with Ana)”), each linking to it in Pocket Trails and on the timeline at the time you set off; today an Outdoors card with who is out now and back by when, the next outing within a week and the recent ones. The tracks, packing lists and your safety contact stay in Pocket Trails | Pocket Core link (`trails:read`), or URL + token |
| **Pocket Booking** | the bookings people made with you: the ones taking place that day (“2 bookings: 10:00 Intro call with Ana Marić, 14:30 Consultation with Marko (waits for you)”) with the page they booked, how long, the meeting link or the place, the ones that wait for you to confirm marked, each linking to the booking in Pocket Booking and on the timeline at its time, and apart the ones people booked that day (for whatever day); what they wrote and their contact details stay in Pocket Booking | Pocket Core link (`booking:read`), or URL + token |
| **Pocket Cameras** | what your cameras saw: visitors, deliveries, vehicles, animals and doorbell rings at the time they happened, each with the AI's one sentence (“A courier leaves a parcel at the front door.”) and the camera, the ones that sent an alert, and when the house switched to Away or Night — each linking to the event in Pocket Cameras |
| **Pocket Contacts** | birthdays and anniversaries of the day, with the age they turn | Pocket Core link, or URL + token |
| **PinePods** | podcast episodes and minutes per day (spread-out episodes count on each day) | Pocket Core service, or URL + API key |
| **Audiobooks** | audiobooks you listened to, per title, with minutes — from **Pocket Audiobooks** (its history of every Audiobookshelf app, through a Pocket Core link `listening:read`; the default with Core) or Audiobookshelf's own sessions (its podcasts too), which also fill in while Pocket Audiobooks' link is off | Pocket Core link, or a Pocket Core service (your own ABS account, or the box's admin key for an admin), or URL + admin API key |
| **Requests** | films, shows and albums you asked for, and when they arrived — from **Pocket Requests** (through a Pocket Core link `requests:read`; the default with Core) or Jellyseerr, which also fills in while Pocket Requests' link is off | Pocket Core link, or a Pocket Core service, or URL + API key |
| **Forgejo** | commits pushed per repository, new repositories, tags, pull requests | Pocket Core service, or URL + read-only token |
| **Nextcloud** | tasks completed (every list), events and contact birthdays, over CalDAV | Pocket Core service, or URL + user + app password |
| **Pocket Documents** | documents added, with correspondent and type, each linking to the document | Pocket Core link, or URL + token |
| **Pocket Invoicing / Split / Inventory** | invoices and payments, shared expenses, stock changes | Pocket Core link, or URL + token |
| **Weather** | the day's weather at home, or where your location source says you were — from **Pocket Weather** while its link is on (your home place there, your weather diary with your own note on the day, and today's warnings: “Warning: Strong wind; Rain, 3–8 °C, 3 mm”), else straight from Open-Meteo, which also fills in when Pocket Weather is not connected or has no place for you yet | Pocket Core link (`weather:read`), or a home location (Open-Meteo, no key) |
| **Any other Pocket app** | whatever the app says happened on your day: its own line, its things with their times, each linking back to the app | Pocket Core, and an app that offers its day (nothing to set up in Day) |

All optional. A day only shows the sources you connected. With **Pocket Core** on the box: registers itself, publishes `day.entry_written`, `day.moment_created` and `day.story_created`, accepts paired-phone tokens, and shows “Sign in with Pocket Core” on the login page with no OIDC configuration at all.

Pocket Move can copy your journal out and bring a journal in.

**A new Pocket app becomes a source on its own.** The sources in the table are written out in Day, one by one. An app does not need that any more: it says in its own manifest that it can tell what happened on a day (the `day` capability of Pocket Core) and answers `GET /api/v1/pocket/day/{date}` in the one shape every app uses. Day asks Pocket Core who offers it for you (one rule in its manifest, `pocket:day` in every app, with one switch on Core's Links page) and reads each of them, as you, with a fresh token per fetch. **Nothing is added in Day**: the app's label, name, icon and its words for its things ("outfit", "outfits") come from the app, and its day shows with the card, the timeline lines and the journal line every activity source gets. Such a source is listed under Settings → Sources after Day's own; it comes through Pocket Core only (no URL or key to paste) and each person can switch it off for themselves. What the app said about itself is kept with your days, so an old day still reads well when the app is gone. An app that already has a source of its own in the table keeps that one, whatever it offers. Without Pocket Core, or with a Pocket Core from before capabilities, nothing changes.

**The Pocket apps through Pocket Core.** Each Pocket app source (Habits, Bookshelf, Travel, Kitchen, Garage, Invoicing, Split, Inventory, Documents, Money) has a connection per person under Settings → Sources: **Pocket Core** (Day reads as you through a Core app link — a fresh five-minute token per fetch, one read-only scope per app, nothing to paste, and every person on the box gets their own), **Direct** (your own URL + API token) or **Off**. Until you choose, a saved token means Direct and otherwise Pocket Core. Switch a link off in Pocket Core (for yourself under Settings → Apps acting for me, or for the box under Links) and the next pull skips that source: the day is not marked failed, Settings says why. The scopes Day asks for: `habits:read`, `books:read`, `trips:read`, `cooklog:read`, `vehicles:read`, `invoices:read`, `groups:read`, `activity:read`, `documents:read`, `transactions:read`. Pocket Documents replaced Paperless-ngx: the days already filled from Paperless keep their documents and show under Pocket Documents; documents brought over from Paperless (or restored from an export) do not count as added on the day of the import.

**The other services through Pocket Core.** Immich, Maloja, Dawarich, Jellystat, PinePods, Audiobookshelf, Jellyseerr, Forgejo and Nextcloud have the same three modes, through Pocket Core *service connections*: Day asks Core for the service's address and your own key there (the box's key only when you are an admin) and keeps neither; the Core SDK reuses the answer for a minute and rides out a Core restart, Test connection always asks afresh. A member with no account of their own in a service is “not connected” and the source is skipped; Settings says whose key a connected one uses. Until you choose, a saved key (for Maloja, a saved URL) means Direct, so an existing setup changes nothing. Filters that are not credentials (the Jellystat and Audiobookshelf users, the Forgejo user name) apply in every mode.

With Pocket Core on the box, Direct is an advanced option (the switch shows Pocket Core | Off, Direct behind “Advanced: connect directly with a URL and key”, or right away if you are on Direct), and Day reports everybody's mode to Core so its Links page shows Direct connections too.

## AI (optional)

Settings → AI takes an OpenAI key (or any OpenAI-compatible endpoint). Default model `gpt-5.4-mini`, dictation `gpt-4o-mini-transcribe`. Without a key every AI button stays hidden.

| Feature | Where | What it does |
|---|---|---|
| **Draft my day** | day page | A first-person draft from the facts, moments and pins — or only the sentences your own text is missing. Never invents feelings. |
| **Tonight's question** | day page, evening push | One question about something concrete in the day (“what took you to the coast?”) instead of the generic prompt. |
| **Suggest** | day page | A highlight, tags from your own tag vocabulary and a mood, from what you wrote. |
| **Dictation** | entry, moments, Ask | 🎙 record in the browser, written out and added: by **Pocket Voice** on your server when Day may use it, otherwise by your OpenAI key. |
| **Stories** | Calendar, Year, Stories | The week, month or year as a short story in the second person; the week is pushed on Sunday evening. |
| **Ask your journal** | Ask | Plans a date window and keywords, reads the matching days, answers with linked dates. |
| **What goes with a good day** | Year | Average mood with vs without walks, sun, cooking, photos, TV… — plain arithmetic, shown even without a key. |

The model only ever sees plain-text summaries of the days it needs — never photos — and “Send what I wrote” can keep your own words out of it. Token use per feature is listed under Settings → AI. It writes in the language of your entries unless you set one.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/ask.png" alt="Ask your journal: questions answered with links to the days"></td>
    <td width="50%"><img src="docs/screenshots/settings-ai.png" alt="Settings → AI: key, model, language, options and token usage per feature"></td>
  </tr>
  <tr>
    <td align="center"><sub>Ask: answers with the days they came from.</sub></td>
    <td align="center"><sub>Settings → AI: what is sent, and what it cost in tokens.</sub></td>
  </tr>
</table>

## Run it

```bash
mkdir pocket-day && cd pocket-day
curl -fsSLO https://raw.githubusercontent.com/abjelosevic88/pocket-homelab-day/main/docker-compose.yml
docker compose up -d
# open http://localhost:8080, create your account, then Settings → Sources
```

Or with plain Docker:

```bash
docker run -d --name pocket-day -p 8080:8080 -e TZ=Europe/Berlin -v $PWD/data:/data ghcr.io/abjelosevic88/pocket-homelab-day:latest
```

Or the binary from the [releases](https://github.com/abjelosevic88/pocket-homelab-day/releases): `DATA_DIR=./data ./pocket-day`. A systemd unit is in `deploy/systemd/`.

Set `TZ`: a day is midnight to midnight in that zone. Want to look around first? `DEMO_DATA=true AUTH_MODE=none` seeds six weeks of journal and synthetic facts (the screenshots above are that demo).

## Documentation

- [Configuration](docs/configuration.md) — every environment variable, auth modes, CLI, how facts are pulled and frozen
- [API](docs/api.md) — REST API, the Homepage dashboard, phone-shortcut endpoints
- [Reverse proxy](docs/reverse-proxy.md)
- [Backup & restore](docs/backup.md)
- [Roadmap](docs/roadmap.md)

## Develop

```bash
make dev      # Go API on :8080 with demo data + Vite on :5173
make test     # go vet, go test, tsc
make          # build web/dist and the binary
make docker   # local image
```

Go 1.26 + chi + modernc SQLite (pure Go, no CGO); React 19 + Vite + TypeScript, no UI framework. Source fetchers live in `internal/sources/`, one file each; `capability.go` is the one that reads any app offering its day, and `internal/server/discovered.go` finds those apps.

## Sibling projects

Pocket Day is one of the Pocket Homelab apps — small single-binary servers that talk to each other, and the one that reads all the others: [Pocket Habits](https://github.com/abjelosevic88/pocket-homelab-habit-tracker), [Pocket Health](https://github.com/abjelosevic88/pocket-homelab-health), [Pocket Still](https://github.com/abjelosevic88/pocket-homelab-still), [Pocket Requests](https://github.com/abjelosevic88/pocket-homelab-requests), [Pocket Inventory](https://github.com/abjelosevic88/pocket-homelab-inventory), [Pocket Bookshelf](https://github.com/abjelosevic88/pocket-homelab-bookshelf), [Pocket Split](https://github.com/abjelosevic88/pocket-homelab-cost-split), [Pocket Clips](https://github.com/abjelosevic88/pocket-homelab-clips), [Pocket Travel](https://github.com/abjelosevic88/pocket-homelab-travel), [Pocket Garage](https://github.com/abjelosevic88/pocket-homelab-garage), [Pocket Kitchen](https://github.com/abjelosevic88/pocket-homelab-kitchen).

## Choosing the AI provider

In Settings, text generation defaults to **Automatic — prefer Pocket AI**.
If Pocket Core reports an enabled link from this app to Pocket AI, generation
uses Pocket AI's Claude account and model for the signed-in person. Otherwise,
automatic mode uses that person's saved OpenAI-compatible configuration. You
can explicitly select **Pocket AI** or **OpenAI**. Standalone installs need no
Pocket Core or Pocket AI and continue to use their own API keys.

Upgrade Pocket AI and this app together. On existing Core installations, approve
the new **Generate text** (`inference:write`) link under **Core → Links**; new
permissions are not automatically granted by an app update. The person's
**Apps acting for me** switch must also be enabled. Existing opt-outs are
preserved. Every generation request obtains a fresh, person-scoped token.

Core outages and Pocket AI generation failures are reported without silently
retrying against OpenAI. Pocket AI runs a text-only, temporary Claude session
without tools, filesystem access, MCP servers or saved conversation history.
The model and Claude account come from the person's Pocket AI settings.

Dictation is separate from text generation. When the person's Day → Pocket Voice
**Write out speech on this server** (`voice:transcribe`) link is on in Pocket Core
— or the Pocket Voice source is on Direct with its URL and token — the recording
goes to Pocket Voice on the box (its whisper and the person's language and words
settings there; nothing is kept) and Settings → AI says “Dictation is written out
by Pocket Voice on your server”. Otherwise it needs the person's OpenAI-compatible
key and audio-transcription endpoint, as before. New links arrive switched off:
an admin turns this one on in **Core → Links**. While Core does not answer, the
recording is not sent anywhere (not to OpenAI instead).

Pocket AI model selection: AI settings offer the models discovered from your connected Claude account. “Use Pocket AI default” follows your current model in Pocket AI (Sonnet when no model is set). An explicit choice is saved per person in this app and never changes the Pocket AI default or your OpenAI model. Loading models does not create a chat or send a generation prompt. If a saved model is no longer offered, choose another model or return to the default; generation does not silently substitute a different model.
