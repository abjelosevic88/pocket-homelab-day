# Configuration

Everything is an environment variable with a sensible default. Sources, the AI key, the home location and notifications are seeded from the environment into the **owner's** settings (the first admin) and then edited under **Settings**; the saved values win. Those tokens are the owner's own accounts, so every other account starts with no sources and connects their own under Settings → Sources: settings, facts and the journal are all per person.

## Server
| Variable | Default | |
|---|---|---|
| `TZ` | container default (UTC) | **Set it.** A day is midnight to midnight in this zone. On Alpine/distroless also bind-mount `/usr/share/zoneinfo`. |
| `PORT` / `HOST` | `8080` / `0.0.0.0` | |
| `BASE_URL` | | public URL, used for links in pushes |
| `DATA_DIR` | `./data` (`/data` in the image) | database and backups |
| `DB_PATH` | `$DATA_DIR/pocket-day.db` | |
| `LOG_LEVEL` / `LOG_FORMAT` | `info` / `text` | `debug` logs every failed source fetch |
| `TRUST_PROXY` | `true` | honour `X-Forwarded-For` |
| `METRICS_ENABLED` | `true` | Prometheus `/metrics` |
| `CORE_URL` / `CORE_REGISTRATION_KEY` | – | [Pocket Core](https://git.bjelke.org/abjelosevic88/pocket-homelab-core): register on start (the key is needed once; the minted app token lives in `$DATA_DIR/core.token`), publish `day.entry_written` / `day.moment_created` / `day.story_created`, accept the tokens Core hands to paired phones, and report everybody's connection modes (core / direct / off) for Core's Links page |
| `CORE_APP_URL` | `BASE_URL` | How Core reaches this app for health checks (e.g. `http://host.docker.internal:8177`) |
| `DEMO_DATA` | `false` | six weeks of journal and synthetic facts |

## Auth
| Variable | Default | |
|---|---|---|
| `AUTH_MODE` | `local` | `local` (built-in login, plus “Sign in with …” when an OpenID Connect client is configured or issued by Pocket Core), `proxy` (trust a header from an SSO proxy), `none` (single user, trusted LAN) |
| `AUTH_PROXY_HEADER` / `AUTH_PROXY_EMAIL_HEADER` | `Remote-User` / `Remote-Email` | |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | | create the first admin on an empty database |
| `OIDC_ISSUER` / `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | | sign in with an OpenID Connect provider (Pocket Core, PocketID, Authelia, Authentik, Keycloak…). Needs `BASE_URL`; the callback is `BASE_URL/api/v1/auth/oidc/callback`. On a box with Pocket Core none of these are needed — the app receives its client when it registers. |
| `OIDC_NAME` | `single sign-on` | button label: “Sign in with …” (“Pocket Core” for the client Core issued) |
| `OIDC_AUTO_CREATE` | `true` | give an unknown (verified) email a member account instead of refusing it; always on for the client Core issued, since Core already vouches for the person |
| `SESSION_TTL` | `720h` | |
| `SECURE_COOKIES` | `false` | `true` behind HTTPS |

## The day
| Variable | Default | |
|---|---|---|
| `HOME_LAT` / `HOME_LON` / `HOME_PLACE` | | weather location for days spent within ~40 km of home |
| `BACKFILL_DAYS` | `90` | how far back facts are pulled on first start and by “Backfill missing days” |
| `DEFAULT_CURRENCY` | `EUR` | |

## Sources

Each source takes `<NAME>_URL`, a secret as `<NAME>_TOKEN` / `<NAME>_API_KEY` / `<NAME>_KEY`, an optional `<NAME>_PUBLIC_URL` (what the browser opens for ↗ links) and `<NAME>_EXTRA`. Names: `DAWARICH`, `IMMICH`, `MALOJA`, `JELLYSTAT`, `FIREFLY`, `HABITS`, `BOOKSHELF`, `TRAVEL`, `KITCHEN`, `GARAGE`, `PINEPODS`, `AUDIOBOOKSHELF`, `JELLYSEERR`, `FORGEJO`, `NEXTCLOUD`, `DOCUMENTS`, `INVOICING`, `SPLIT`, `INVENTORY`. `_EXTRA` is: the Jellyfin user for Jellystat, the users to keep for Audiobookshelf (comma separated), the user name for Forgejo and Nextcloud. `JELLYSTAT_USER` (= `JELLYSTAT_EXTRA`) keeps only one Jellyfin user's plays.

`DOCUMENTS_*` is **Pocket Documents** (a URL like `http://…:8183` and a `pd_…` API token from Pocket Documents → Settings → API tokens; on a box with Pocket Core neither is needed). It replaced Paperless-ngx: `PAPERLESS_*` is ignored (a warning is logged at start), and migration 0005 renamed the facts and pins frozen while Day read Paperless to the `documents` source, so those days show as before and are not pulled again. Documents that came over from Paperless or from an export (`source` `paperless` / `import`) are not counted as added on the day of the import. The day's documents link to `<Pocket Documents public URL>/documents/{id}`.

`FIREFLY_*` is the money source, shown as **Pocket Money**: any Firefly III-compatible API — Pocket Money's `http://…:8178/firefly` with a Money API token, or a real Firefly III with a personal access token. The internal name stays `firefly`, so days already frozen from Firefly III keep their facts and are not pulled again.

### Pocket apps: Pocket Core, Direct or Off

The Pocket app sources (`HABITS`, `BOOKSHELF`, `TRAVEL`, `KITCHEN`, `GARAGE`, `INVOICING`, `SPLIT`, `INVENTORY`, `DOCUMENTS` = Pocket Documents, `FIREFLY` = Pocket Money) are reached per person in one of three ways, chosen in Settings → Sources:

| Mode | How |
|---|---|
| **Pocket Core** | Day acts for the person through a Pocket Core app link: every fetch asks Core for a fresh five-minute `pcx_` token for that person and that app, so a link switched off in Core stops the next pull. Nothing to paste; every person on the box gets their own data. |
| **Direct** | the URL and API token in Settings (or from the environment, for the owner). Without a URL the app's address comes from Core. |
| **Off** | not pulled. |

Not chosen yet: Direct when a token is saved (so pasted tokens keep working until the person switches), Pocket Core on a box with Core, Direct otherwise. A source that was switched off before modes existed counts as Off.

Day declares its uses in the manifest, one read-only scope per app — plus `voice:transcribe` on Pocket Voice, for dictation — (the targets only open these routes to it):

| App | Scope | Day reads |
|---|---|---|
| habits | `habits:read` | `GET /api/v1/days/{date}` |
| health | `health:read` | `GET /api/v1/day/{date}` |
| still | `mindfulness:read` | `GET /api/v1/day/{date}` |
| home | `home:read` | `GET /api/v1/day/{date}` |
| renewals | `renewals:read` | `GET /api/v1/day/{date}` |
| wealth | `wealth:read` | `GET /api/v1/day/{date}` |
| pets | `pets:read` | `GET /api/v1/day/{date}` — vet visits, vaccines, treatments, grooming and symptoms, weighings and birthdays; food bought and care that was only due stay out |
| parcels | `parcels:read` | `GET /api/v1/day/{date}` — delivered (with the time and days on the way), sent, ordered, ready to pick up, problems and sent back; parcels only expected that day are in the card, not the summary |
| sign | `signing:read` | `GET /api/v1/day/{date}` — sent for signing (to whom), signed by others, everyone signed, and what you signed (approved, read) yourself |
| places | `places:read` | `GET /api/v1/day/{date}` — visits (with whom, rating, time spent, cost), visits planned for the day, and places saved that day (a place saved and visited the same day is said once) |
| voice | `voice:read`, `voice:transcribe` | `GET /api/v1/day/{date}` — the memos written out that day (title, kind, time, length, summary, words, where each went), journal memos first in the summary; memos still being written out or failed stay out. `POST /api/v1/transcribe` (multipart `file`, `language`) — dictation written out on the box instead of by OpenAI, when this link is on (or the source is on Direct); nothing is kept |
| wallet | `wallet:read` | `GET /api/v1/day/{date}` — the tickets and boarding passes starting that day, past (archived) ones too: what, where, when, seat, gate, flight or booking, trip; each links back to its pass |
| fitness | `fitness:read` | `GET /api/v1/day/{date}` — the workouts finished that day: name, start, minutes, sets, records, how it felt, notes, and each exercise with its sets in words (runs of the same set folded: “3 sets of 115 kg × 5”); each links back to its workout. `other` (Pocket Health’s runs and rides) is left to the health source |
| nutrition | `nutrition:read` | `GET /api/v1/day/{date}` — the day’s meals with their foods and calories, the totals against the budget (the calorie goal plus what was burned) and the protein, carbs and fat goals, water against its goal, and the person’s note; a meal is on the timeline at its first entry only when it was logged that day. The note stays out of the AI’s brief; the brief gets a Food line (the meals and their foods on the detailed days) |
| blog | `blog:read` | `GET /api/v1/day/{date}` — the posts that went live that day (title, time, words, blog, excerpt, the public post’s URL) and the posts begun that day and not published then (a draft’s URL is its preview), with the day’s readers and comments; headline = posts published. The AI’s brief gets a Blog line (published posts’ excerpts on the detailed days) |
| chat | `chat:read` | `GET /api/v1/day/{date}` — the day’s messages (how many, how many by the person, photos, voice messages), each conversation with its messages, the plans suggested in messages (conversation, who, the message, the day and time it is for) and the cards shared from other Pocket apps (app, title, subtitle); a conversation links to `/c/{id}`, a plan or a card to its message `/c/{id}?m={message}`; headline = messages. The words of the messages stay in the Chats card: the summary (“Chatted in Family (8 messages), Weekend hikers (4); 2 photos; plans: Friday 20:00 (Family); 1 thing shared”) and the AI’s brief say which conversations and when the plans are for, never what anyone wrote; the brief’s Chat line adds the shared cards’ titles on the detailed days |
| forms | `forms:read` | `GET /api/v1/day/{date}` — the answers that came in to the person’s forms that day (time, form, who — their name, else their email — the answer’s one-line preview, a link to the answer in Pocket Forms) and the forms opened for answers that day (title, a link to the public form); headline = answers. The whole answers stay in Pocket Forms: the summary (“2 answers: Ana Kovač to “Client brief”, Marko to “RSVP”; opened “Summer party RSVP””) says who answered which form; the AI’s brief adds each answer’s preview line on the detailed days. An answer is on the timeline when it came in |
| crm | `crm:read` | `GET /api/v1/day/{date}` — the lines on your deals' timelines that day (kind — note, call, meeting, email, step, stage, won, lost, made, created — title, time, the deal and its link; a talk's or a step's note clipped to a line for the card) and the deals whose next step was due that day (next step, company or person, stage, amount); `GET /api/v1/deals/{id}` for the company of a deal added, won or lost that day (at most 12). Headline = lines. The notes stay in Pocket CRM: the summary (“Won: Online shop for cakes (Pekara Marić); call — Booking site; 3 next steps were due”) says what happened to which deal; the AI’s brief adds each line's title and the next steps due on the detailed days. A line is on the timeline at its time (things made in other apps stay in the Deals card) |
| league | `league:read` | `GET /api/v1/day/{date}` — the games planned that day in the person's groups (title, group, sport emoji, time, venue, status planned · voting · cancelled, their answer in · maybe · out · not yet, how many are in, a link to the game) and the results they played that day (group, the result line, W · D · L, a link to its game or the group's results). Headline = results + games they were in without a result. The summary (“Won in Tuesday Tennis: Aleksandar beat Marko Petrović 6–4 6–3; Padel crew at 18:00, Padel Centar Stup (maybe)”) has the results and the games they were in or might be in (the games they said no to or have not answered stay in the Sport card, with an answer badge); the AI’s brief adds every game with their answer and how many were in on the detailed days. A game is on the timeline at its time, with its result when it was played; the groups' chat stays in Pocket League |
| tables | `tables:read` | `GET /api/v1/day/{date}` — the rows of the person's tables with a date on that day (id, title, table and its icon, base, the date field, the date — with a time `YYYY-MM-DDTHH:MM` when it has one — and the row's link); a row with two dates that day comes once per date. Headline = rows. The rest of the row stays in Pocket Tables: the summary (“Ana Marić at 14:30 (Clients: Visit); Logo for the bakery (Projects: Due) and 2 more rows”) and the AI's brief (every row with its table and base on the detailed days) only carry the row's name. A row whose date has a time is on the timeline at it; the others stay in the From your tables card |
| rentals | `rentals:read` | `GET /api/v1/day/{date}` — the day in the person's rentals (kind payment · lease · repair · inspection, title — “Rent in: €650.00”, “Lease started”, “Repair reported: Leaking tap”, “Moving-in inspection” — the lease or place, a link to it in Pocket Rentals); and, for today only, `GET /api/v1/today` — the rent late (lease, place, tenants' names, what is still owed, days late), the rent due by today (not the coming days) and the urgent repairs still open (title, place, status). Headline = the day's items. The summary (“Rent in: €650.00 (Flat 2 — Ana Marić); Repair reported: Leaking tap (Flat 1, Obala 12) and 1 more”) carries the day's items; what needs you today is in the Rentals card and, as counts (“today: 2 rents late, 1 due today, 1 urgent repair”), in the AI's brief. Rentals gives the items no time: they are on the timeline without one. The tenants' details and the books stay in Pocket Rentals |
| trails | `trails:read` | `GET /api/v1/day/{date}` — the outings of that day, not the ones called off (title, status planned · out · done, activity, the time set off, distance, height gained, minutes, rating, who came along, Trails' own line “12.4 km · 980 m up · 4 h 30 min · with Ana”, a link to it); and, for today only, `GET /api/v1/summary` — the outings out now (with their back-by time) and the next one, kept when within a week (when that is the one you are out on, the next planned one from `GET /api/v1/outings?status=planned&from=&to=&limit=1`), how many wait for a rating — and `GET /api/v1/outings?status=done&from=&to=&order=desc&limit=3`, the ones done in the two weeks before. Headline = outings done or out. The summary (“Hike: Trebević from Sarajevo (12.4 km · 980 m up · 4 h 30 min · with Ana); Run by the river at 18:00 (planned)”) has the day's outings, the done ones first; the AI's brief gets an Outdoors line with every outing on the detailed days and, today, who is out and the next outing (“today: out now on Hike: Trebević (back by 17:30); next: Run by the river in 2 days (Sat 08:00)”). An outing with a time is on the timeline at it. The tracks, packing lists and your safety contact stay in Pocket Trails |
| booking | `booking:read` | `GET /api/v1/day/{date}` — the bookings that take place that day (time and end, the booking page, emoji, who booked — their name, else their email — status, the place or meeting link, a link to the booking in Pocket Booking; cancelled and declined left out) and the bookings people made that day (`made`, for whatever day); headline = bookings taking place. `pending` ones are marked “waits for you”. The summary (“2 bookings: 10:00 Intro call with Ana Marić, 14:30 Consultation with Marko (waits for you); booked that day: Lejla for Intro call on 20 Nov”) and the AI’s brief say when, for what and with whom (on the detailed days, where: the place or “by video”), never the guests’ answers, emails or phone numbers. A booking is on the timeline at its time |
| cameras | `cameras:read` | `GET /api/v1/day/{date}` — the events of that day (time, camera, what was seen: people, vehicles, animals, parcels, doorbell rings; the AI's sentence; whether it alerted; a link to the event) and the changes of mode (Away, Night, Home, Off) with why |
| bookshelf | `books:read` | `GET /api/v1/books` |
| travel | `trips:read` | `GET /api/v1/trips` |
| kitchen | `cooklog:read` | `GET /api/v1/cooklog` |
| garage | `vehicles:read` | `GET /api/v1/vehicles`, `/vehicles/{id}/fuel`, `/vehicles/{id}/records` |
| invoicing | `invoices:read` | `GET /api/v1/invoices`, `/payments` |
| split | `groups:read` | `GET /api/v1/groups`, `/groups/{id}`, `/groups/{id}/expenses` |
| inventory | `activity:read` | `GET /api/v1/activity` |
| documents | `documents:read` | `GET /api/v1/documents?added_from=&added_to=&sort=added&limit=500&no_facets=1` |
| money | `transactions:read` | `GET /firefly/api/v1/about`, `/firefly/api/v1/transactions` |
| requests | `requests:read` | `GET /api/v1/day/{date}?tz=`, `/api/v1/requests?limit=1` — feeds the Requests source (id `jellyseerr`) when a person picks Pocket Requests (the default with Core); a connected Jellyseerr fills in while the link is off |
| weather | `weather:read` | `GET /api/v1/day/{date}` (with `?lat=&lon=` for a day the location source places more than ~40 km from home), and for today `GET /api/v1/warnings` (the active ones whose `day` is today) — feeds the weather source while the link is on: Pocket Weather's home place, the diary day with the person's own note, today's warnings. Open-Meteo for the home location in Day answers instead while the link is off, when it is refused at fetch time, and when Pocket Weather has no place for the person yet (404); other errors are the day's error |
| watch | `watching:read` | `GET /api/v1/history?from=&to=&limit=500` (a day either side, times decide), `/api/v1/history?limit=1` — feeds the Watched source (id `jellystat`) when a person picks Pocket Watch (the default with Core); a connected Jellystat fills in while the link is off |

plus `GET /api/v1/auth/me` (and the open `/healthz`) for “Test connection”. A link that is off — or a person Core does not let use the app — means the source is skipped for the day, not recorded as failed; Settings → Sources says why (“you switched the Day → Pocket Garage link off …”). If Core does not answer, sources in Pocket Core mode are skipped for that pull. **Disconnect** (Direct) clears the URL and token; values from the environment are copied into the owner's settings once, so a disconnected token stays gone after a restart.

### Third-party services: Pocket Core, Direct or Off

The other sources (`IMMICH`, `MALOJA`, `DAWARICH`, `JELLYSTAT`, `PINEPODS`, `AUDIOBOOKSHELF`, `JELLYSEERR`, `FORGEJO`, `NEXTCLOUD`) have the same three modes, through Pocket Core **service connections** (Core v0.15+). Day lists them in its manifest under `services`, so Core shows a “Use your Immich” link per service with the admin's switch and each person's:

| Mode | How |
|---|---|
| **Pocket Core** | Day asks Core (`POST /api/v1/services/credential`) for the service's address and the person's credential there; Day itself keeps neither, the Core SDK reuses the answer for a minute (a pull or a page of Immich thumbnails asks once; a switch-off in Core applies within that minute) and, while Core cannot be reached, the last answer for up to 15 minutes, so a Core restart does not stop the pulls. **Test connection** always asks Core afresh. The person's own key (set in Core by hand or by a connector) is used when there is one; the box's key only when the person is an admin. A member with no account of their own gets `no_account`: “not connected”, the source is skipped, nothing fails. |
| **Direct** | the URL and key in Settings (or from the environment, for the owner), as before. |
| **Off** | not pulled. |

Not chosen yet: Direct when a key is saved (Maloja, which needs no key: when a URL is saved), Pocket Core on a box with Core, Direct otherwise; switched off before modes existed counts as Off. Settings → Sources says “Connected through Pocket Core (your own key)” or “(the box's key)”, or why not (“you have no account of your own in Immich yet; ask the admin or let a connector create one”). Whether a service is on comes from `GET /api/v1/links/status` (`service:<type>`, scope `account`); whose key it is, from the last credential Day was handed (the Settings page asks once when it does not know yet).

### Direct connections on Core's map

Core cannot see a URL and key pasted into Day, so Day reports every person's mode in effect per source (what Settings → Sources shows, defaults included) with `PUT /api/v1/links/modes`: targets `habits`, `bookshelf`, `travel`, `kitchen`, `garage`, `invoicing`, `split`, `inventory`, `documents`, `money` (the money source) and `service:<type>` for the services, mode `core` / `direct` / `off`. One call for everybody after each registration (on start and every 30 minutes) and right after a person's modes change (a mode picked, Disconnect, a key pasted or cleared). Report only; failures are logged.

In Settings → Sources on a box with Core the switch shows **Pocket Core | Off**; Direct is behind “Advanced: connect directly with a URL and key” (shown at once to anyone already on Direct). Without Core, Direct is shown as before.

| Source | Core type | Credential from Core | How Day sends it |
|---|---|---|---|
| Immich | `immich` | `API_KEY` | `x-api-key` header (also for thumbnails) |
| Maloja | `maloja` | — (address only) | none, the read API is open |
| Dawarich | `dawarich` | `API_KEY` | `api_key` query parameter |
| Jellystat | `jellystat` | `API_KEY` | `x-api-token` header |
| PinePods | `pinepods` | `API_KEY` | `Api-Key` header |
| Audiobookshelf | `audiobookshelf` | `TOKEN` | `Authorization: Bearer`; with the person's own key Day reads `/api/me/listening-sessions` (their sessions), with the box's admin key `/api/sessions` and the users filter |
| Jellyseerr | `jellyseerr` | `API_KEY` | `X-Api-Key` header |
| Forgejo | `forgejo` | `TOKEN` | `Authorization: token …` |
| Nextcloud | `nextcloud` | `USERNAME` + `APP_PASSWORD` | basic auth (CalDAV); the user name typed in Settings is the fallback |

`_EXTRA` values that are not credentials (the Jellyfin user for Jellystat, the Audiobookshelf users, the Forgejo user name) and `_PUBLIC_URL` apply in every mode. **Disconnect** clears the URL and key (and the Nextcloud user name); environment values are copied once, like the Pocket apps'.

Inside Docker, reach sibling containers by service name or `http://host.docker.internal:PORT` with `extra_hosts: ["host.docker.internal:host-gateway"]`.

## How facts are pulled

- Every 30 minutes the server pulls **today and yesterday** from every connected source (for a source in Pocket Core mode: while its link is on, and for a service while the person has an account there), in parallel, with a 90-second budget per source.
- Days before yesterday are **frozen**: once a source has answered for a day it is not asked again. “↻ Pull again” on a day, or a forced backfill, re-fetches.
- A failed fetch keeps the earlier payload and marks the card *stale*.
- The first start (and each restart) runs a background **backfill** of `BACKFILL_DAYS` for every account with their own sources, one day every 1.5 s, skipping days that already have every source.
- **Habits journal as the entry:** on a day with no words written in Pocket Day (a mood or tags alone do not count), the person's own Pocket Habits journal (from their own Habits source) becomes their entry — the “good thing” line as the highlight, the important note and the “bad thing” line as the text. It follows Habits until you edit it here (then it is yours) and stays gone if you remove it. It counts as written: streaks, the calendar, memories, the AI and the evening push see it.
- Weather: the home location, unless the day's Dawarich bounds are more than ~40 km away — then the centre of that day's movement. Home is Pocket Weather's home place while the Day → Pocket Weather link is on, else the home location in Day (Open-Meteo, straight).

## AI
| Variable | Default | |
|---|---|---|
| `OPENAI_API_KEY` | | seeds Settings → AI; empty = AI off |
| `OPENAI_MODEL` | `gpt-5.4-mini` | any chat-completions model; reasoning models get `reasoning_effort: low` |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | any OpenAI-compatible endpoint |

Dictation model, the writing language, tonight's question, the Sunday week story and whether your own words are sent are set in the UI.

## Changes as they happen

With Pocket Core, Day keeps one connection open to Core's event stream and listens to the apps it reads (`<app>.*` for every Pocket app source, the apps that feed one — Movement, Music, Audiobooks, Requests, Watch, Weather — and every app that brings its own day). When one of them says something happened for a person (a meal logged, a habit marked, money spent), Day pulls that source again for that person and that day a few seconds later (a burst is one pull), instead of waiting for the 30-minute refresh. The day is the one the event names (`date`, `day`, or a moment like `started_at`), else the day it happened; one that has not come yet refreshes today. If what Day stored now reads differently, the person's open tabs reload that day in place.

- It needs the **Pocket Day → every app: `events:read`** link switched on in Pocket Core (one switch; each person can turn single apps off). Until then, and whenever Core or the stream is away, the 30-minute refresh carries on as before.
- Strictly per person: Core sends only the events of people whose link lets Day read them; each must name one person (`user_email`, `owner_email` or `user`), and only that person's day is pulled, with their own sources. A tab hears only that one of its own days changed, never what the event said.
- After a drop it connects again (waiting longer each time it fails) and goes on after the last event it saw, also across restarts. `/healthz` says `live_events`: `connected`, `waiting` or `off` (no Pocket Core).

## Instant money updates

| Variable | Default | Notes |
|---|---|---|
| `MONEY_WEBHOOK_SECRET` | | enables `POST /api/v1/hooks/money` |

In Pocket Money → Settings → Webhooks, add a webhook to `https://<day>/api/v1/hooks/money` for the three transaction events (either format) and put its signing secret here. The request is checked against `X-Pocket-Signature`. A transaction added, changed or deleted then re-pulls the money facts for its day within a few seconds; a burst of changes, like a bulk edit, becomes one pull per day. Without the secret the endpoint answers 404, and the 30-minute refresh carries on as before. The refresh is one person's: the account named by `user_email` (or `data.user.email`) in the signed body or `?user=<email>` on the webhook URL; a webhook that names nobody (today's Pocket Money and Firefly payloads) counts as the owner's, since it was set up with the owner's Pocket Money account.

## Notifications

`NOTIFY_URL` + `NOTIFY_FORMAT` (`apprise` | `ntfy` | `json`). Evening push at the evening hour (default 21:00) unless every user already wrote — with tonight's AI question when AI is on; on Sundays with AI on, the week's story at the same hour; morning push (default 09:00) with yesterday's line and “on this day”.

## CLI

```
pocket-day                          serve
pocket-day backup [-o FILE]         consistent SQLite copy
pocket-day backfill [-from D] [-to D] [-force]
pocket-day reset-password [-email U] [-password P]
pocket-day version
```

## Pocket Podcasts listening history

Select **Pocket Core** for **Pocket Podcasts** in Settings → Sources. Day requests
only `history:read` from the `podcasts` app. Direct connections also work with its
URL and a personal API token. PinePods remains a separate source so historical
facts are preserved when its live connection is switched off.

Day reads `/api/v1/listens?date=YYYY-MM-DD` for actual daily seconds and checks
`/api/v1/listens/dates` every minute. Changed historical dates are refreshed after
offline uploads, even when the rest of that day is frozen. Both apps should use
the same server timezone. Unknown historical times stay unknown; resume positions
and full episode durations are never substituted for listened minutes.
