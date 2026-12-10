import { PocketModelSelect } from '../components/PocketModelSelect'
import { AskButton } from '../components/AskButton'
import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, V1 } from '../lib/api'
import { useApp } from '../lib/app-context'
import type { APIToken, BackfillStatus, BooksState, ConnMode, LocationState, MusicState, RequestsState, WatchState, WeatherState, Settings as SettingsT, Source, SourceName, UsageRow, User } from '../lib/types'
import { SOURCE_APP, SOURCE_LABEL, isBuiltin, sourceInfo } from '../lib/types'
import { DATE_FORMATS, TIME_FORMATS, fmtBytes, fmtDateTime, type DateFormat, type TimeFormat } from '../lib/format'
import { Avatar, Confirm, Field, Loading, Modal, Segmented, SettingRow, Switch, Tabs, useAsync, useIsMobile, useToast } from '../components/ui'
import { Icon, SourceIcon } from '../components/icons'
import { Select } from '../components/Select'
import { LAST_PAGE_KEY } from '../components/Layout'

type TabId = 'general' | 'sources' | 'notifications' | 'ai' | 'profile' | 'people' | 'tokens' | 'data' | 'about'

const TABS: { id: TabId; label: string; icon: string; sub: string }[] = [
  { id: 'general', label: 'General', icon: 'settings', sub: 'The question on every day, date and time formats, units, home and how far back to pull.' },
  { id: 'sources', label: 'Sources', icon: 'layers', sub: 'The apps a day is written from — through Pocket Core, with your own URL and key, or off.' },
  { id: 'notifications', label: 'Notifications', icon: 'bell', sub: 'The evening “How was today?” and the morning “On this day”.' },
  { id: 'ai', label: 'AI', icon: 'sparkles', sub: 'Pocket AI or OpenAI for drafts, stories and Ask; an OpenAI key for dictation.' },
  { id: 'profile', label: 'Profile', icon: 'user', sub: 'Your name, email and password.' },
  { id: 'people', label: 'People', icon: 'users', sub: 'Everyone who has an account on this box.' },
  { id: 'tokens', label: 'API & apps', icon: 'key', sub: 'Personal tokens for phone shortcuts, Raycast and a Homepage widget.' },
  { id: 'data', label: 'Backup & data', icon: 'database', sub: 'Download the database, export or import your journal.' },
  { id: 'about', label: 'About', icon: 'info', sub: 'Version, numbers and the server.' },
]
// the old ?tab= names
const ALIAS: Record<string, TabId> = { notify: 'notifications', users: 'people', api: 'tokens' }

export default function Settings() {
  const { tab: raw } = useParams()
  const navigate = useNavigate()
  const mobile = useIsMobile()
  const legacy = new URLSearchParams(window.location.search).get('tab') || ''
  const want = raw || legacy
  const tab: TabId = (TABS.find(t => t.id === (ALIAS[want] || want))?.id) || 'general'
  const current = TABS.find(t => t.id === tab)!
  const go = (id: TabId) => navigate(`/settings/${id}`, { replace: true })
  const back = () => { const last = sessionStorage.getItem(LAST_PAGE_KEY); navigate(last && !last.startsWith('/settings') ? last : '/') }

  // old links (/settings?tab=sources, ?tab=notify …) land on /settings/<tab>
  useEffect(() => { if (!raw && legacy) navigate(`/settings/${tab}`, { replace: true }) }, [raw, legacy, tab, navigate])
  useEffect(() => { document.querySelector('.set-content')?.scrollTo({ top: 0 }) }, [tab])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.modal-backdrop, .menu, .sel-pop, .palette-backdrop')) back() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="set-page">
      <header className="set-header">
        <button type="button" className="btn ghost icon-only" aria-label="Back to the journal" title="Back to the journal (esc)" onClick={back}><Icon name="chevron-left" size={18} /></button>
        <img src="/favicon.svg" alt="" width={24} height={24} className="set-logo" />
        <h1>Settings</h1>
        <span style={{ flex: 1 }} />
        <AskButton />
      </header>
      {mobile && <div className="set-tabs-mobile"><Tabs tabs={TABS.map(t => ({ id: t.id, label: t.label, icon: t.icon }))} value={tab} onChange={go} /></div>}
      <div className="set-body">
        {!mobile && (
          <nav className="set-nav" aria-label="Settings sections">
            {TABS.map(t => (
              <button key={t.id} type="button" className={`set-nav-item ${t.id === tab ? 'active' : ''}`} aria-current={t.id === tab ? 'page' : undefined} onClick={() => go(t.id)}>
                <Icon name={t.icon} size={16} />{t.label}
              </button>
            ))}
          </nav>
        )}
        <main className="set-content">
          <div className="set-inner" key={tab}>
            <div className="set-title">
              <h2>{current.label}</h2>
              <p>{current.sub}</p>
            </div>
            {tab === 'general' && <General />}
            {tab === 'sources' && <Sources />}
            {tab === 'notifications' && <Notify />}
            {tab === 'ai' && <AISettings />}
            {tab === 'profile' && <Profile />}
            {tab === 'people' && <Users />}
            {tab === 'tokens' && <Tokens />}
            {tab === 'data' && <Data />}
            {tab === 'about' && <About />}
          </div>
        </main>
      </div>
    </div>
  )
}

/** A settings card: title, explanation, actions on the right — Pocket Calendar's section. */
function Section({ title, sub, icon, source, actions, children }: { title: React.ReactNode; sub?: React.ReactNode; icon?: string; source?: string; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="set-section">
      <div className="set-section-head">
        {source ? <SourceIcon source={source} size={32} /> : icon && <span className="set-app-ico"><Icon name={icon} size={17} /></span>}
        <div className="grow"><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
        {actions && <div className="row">{actions}</div>}
      </div>
      {children && <div className="set-section-body">{children}</div>}
    </section>
  )
}

/** "✓ ok" / "✕ failed" test results. */
const TestResult = ({ text }: { text?: string }) => text ? <span className={`small ${text.startsWith('✓') ? 'ok' : text.startsWith('✕') ? 'bad' : 'muted'}`}>{text}</span> : null

// withoutModes drops the per-source modes so saving the form never pins a
// default (a mode is only stored when chosen in a Connection).
const withoutModes = (srcs: Record<string, Source>) => Object.fromEntries(Object.entries(srcs).map(([k, v]) => [k, { ...v, mode: undefined }])) as Record<string, Source>

function useSettingsForm() {
  const { settings, setSettings, user } = useApp()
  const { toast } = useToast()
  const [f, setF] = useState<SettingsT | null>(settings)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!f && settings) setF(settings) }, [settings]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (patch?: Partial<SettingsT>) => {
    if (!f) return
    setBusy(true)
    try { const s = await api.put<SettingsT>(`${V1}/settings`, { ...f, sources: withoutModes(f.sources), ...patch }); setSettings(s); setF(s); toast('Saved') } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }
  return { f, setF, save, busy, isAdmin: user?.role === 'admin' }
}

function General() {
  const { f, setF, save, busy, isAdmin } = useSettingsForm()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ name: string; region: string; lat: number; lon: number }[]>([])
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return }
    const t = setTimeout(() => api.get<typeof hits>(`${V1}/geo/search?q=${encodeURIComponent(q)}`).then(setHits).catch(() => {}), 300)
    return () => clearTimeout(t)
  }, [q])
  if (!f) return <Loading />
  return (
    <div className="stack loose">
      <Section title="Writing" sub="Yours alone — everyone on the box keeps their own.">
        <SettingRow title="The question above the text box" help="Shown on every day page and in the evening push." stack><input value={f.prompt} onChange={e => setF({ ...f, prompt: e.target.value })} maxLength={120} /></SettingRow>
      </Section>
      <Section title="Date, time & units">
        <SettingRow title="Date format"><Select value={f.date_format} onChange={v => setF({ ...f, date_format: v as DateFormat })} options={DATE_FORMATS.map(d => ({ value: d.id, label: d.label }))} /></SettingRow>
        <SettingRow title="Time format"><Select value={f.time_format} onChange={v => setF({ ...f, time_format: v as TimeFormat })} options={TIME_FORMATS.map(d => ({ value: d.id, label: d.label }))} /></SettingRow>
        <SettingRow title="Week starts on"><Segmented value={f.week_start} onChange={v => setF({ ...f, week_start: v as 'mon' | 'sun' })} options={[{ value: 'mon', label: 'Monday' }, { value: 'sun', label: 'Sunday' }]} size="sm" /></SettingRow>
        <SettingRow title="Distances"><Segmented value={f.distance_unit} onChange={v => setF({ ...f, distance_unit: v as 'km' | 'mi' })} options={[{ value: 'km', label: 'km' }, { value: 'mi', label: 'miles' }]} size="sm" /></SettingRow>
      </Section>
      <Section title="Home & weather">
        <SettingRow title="Home location" help="Weather for days spent near home; days your location source places far away get the weather there. With Pocket Weather connected, its home place is used and this one only fills in." stack>
          <div>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={f.home_place ? `${f.home_place} (${f.home_lat.toFixed(3)}, ${f.home_lon.toFixed(3)}) — type to change` : 'Search a town…'} aria-label="Search a town" />
            {hits.length > 0 && <div className="geo-hits">{hits.map((h, i) => <button type="button" key={i} className="geo-hit" onClick={() => { setF({ ...f, home_place: h.name, home_lat: h.lat, home_lon: h.lon }); setQ(''); setHits([]) }}><Icon name="pin" size={15} className="muted" /><span className="grow">{h.name}</span><span className="muted small">{h.region}</span></button>)}</div>}
          </div>
        </SettingRow>
        <SettingRow title="Backfill" help="How many days back to pull facts for on first start and when a new source is connected."><input type="number" min={0} max={3650} value={f.backfill_days} onChange={e => setF({ ...f, backfill_days: Number(e.target.value) })} style={{ width: 110 }} aria-label="Days to backfill" /></SettingRow>
      </Section>
      <Section title="This box" sub={isAdmin ? 'The app title is the same for everyone on this box.' : 'Set by an admin for everyone.'}>
        <SettingRow title="App title" help="Shown in the sidebar and the browser tab."><input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} maxLength={40} disabled={!isAdmin} title={isAdmin ? undefined : 'Only an admin can rename the app'} style={{ width: 220 }} /></SettingRow>
      </Section>
      <div className="row"><button type="button" className="btn primary" onClick={() => save()} disabled={busy}>Save changes</button></div>
      <Section title="How it fits together">
        <dl className="set-dl">
          <div><dt>Your words</dt><dd className="muted">One line, a longer note, a mood and tags per day. Moments are short timestamped lines through the day; a phone shortcut can post them.</dd></div>
          <div><dt>Facts</dt><dd className="muted">Everything the other apps know about the day, pulled in and frozen once the day is over. The journal still reads when a source is gone.</dd></div>
          <div><dt>Pins</dt><dd className="muted">Star a photo, a song, a place or a transaction to keep it at the top of the day.</dd></div>
          <div><dt>Memories</dt><dd className="muted">The same date in earlier years shows on the day page and in the morning push.</dd></div>
          <div><dt>Year</dt><dd className="muted">Month by month, moods, most played, most watched, books, places, trips and the days you starred.</dd></div>
          <div><dt>Keys</dt><dd className="muted"><kbd>←</kbd> <kbd>→</kbd> move a day, <kbd>t</kbd> today, <kbd>n</kbd> write, <kbd>m</kbd> a moment, <kbd>⌘K</kbd> search, <kbd>?</kbd> all of them.</dd></div>
        </dl>
      </Section>
    </div>
  )
}

const SOURCE_HELP: Record<SourceName, { what: string; key: string; url: string; extra?: string }> = {
  dawarich: { what: 'Distance, moving time, how you moved and the stops of the day, from Pocket Movement or Dawarich.', key: 'API key from Dawarich → Account', url: 'https://dawarich.example.com' },
  immich: { what: 'Photos and videos taken that day, with a thumbnail grid proxied through this app.', key: 'API key from Immich → Account settings → API keys', url: 'http://host.docker.internal:2283' },
  maloja: { what: 'What played: listens, top artists, the full track list — from Pocket Music or Maloja.', key: 'no key needed (read API is open)', url: 'http://host.docker.internal:42010' },
  jellystat: { what: 'What you watched in Jellyfin: episodes, films, minutes — from Pocket Watch or Jellystat.', key: 'API key from Jellystat → Settings → API keys', url: 'http://host.docker.internal:3000', extra: 'Jellyfin user name to keep (empty = everyone)' },
  firefly: { what: 'Withdrawals of the day with categories and totals per currency, read from Pocket Money’s Firefly-compatible API.', key: 'Direct: a token from Pocket Money → Settings → API tokens with the URL ending in /firefly (a Firefly III URL with its personal access token works too)', url: 'http://host.docker.internal:8178/firefly' },
  habits: { what: 'The check-in: habits done, tracker values, the journal line.', key: 'Token from Pocket Habits → Settings → API tokens', url: 'http://host.docker.internal:8169' },
  horoscope: { what: 'The Moon (sign and phase), new and full Moons, eclipses and planets turning, your daily horoscope with its scores, and your mood check-in.', key: 'Token from Pocket Horoscope → Settings → API & shortcuts', url: 'http://host.docker.internal:8215' },
  home: { what: 'What was done on the house: repairs, upkeep and purchases with their cost, and the meters you read.', key: 'Token from Pocket Home → Settings → API & shortcuts', url: 'http://host.docker.internal:8229' },
  renewals: { what: 'What you renewed that day, until when and what it cost, and what ran out (passports, insurance, warranties, domains, subscriptions).', key: 'Token from Pocket Renewals → Settings → API & shortcuts', url: 'http://host.docker.internal:8230' },
  pets: { what: 'Your pets’ day: vet visits, vaccines, treatments, grooming and symptoms from the health log, weighings and birthdays (not food bought or care that was only due).', key: 'Token from Pocket Pets → Settings → API & shortcuts', url: 'http://host.docker.internal:8232' },
  sign: { what: 'Your signing: documents you sent for signing, who signed them, what everyone finished signing, and what you signed yourself, each linking back.', key: 'Token from Pocket Sign → Settings → API & shortcuts', url: 'http://host.docker.internal:8234' },
  places: { what: 'Where you went: meals, coffees, drinks and sights with whom, how you liked them and what they cost, what you planned for the day and the places you saved, each linking back.', key: 'Token from Pocket Places → Settings → API & shortcuts', url: 'http://host.docker.internal:8236' },
  wallet: { what: 'Your tickets and boarding passes for the day — the concert, the match, the film, the flight — at their time, with the seat, gate and trip, past ones too, each linking back to the pass.', key: 'Token from Pocket Wallet → Settings → API & shortcuts', url: 'http://host.docker.internal:8238' },
  fitness: { what: 'Your training: each workout you finished — its name, when and how long — with every exercise and its sets in words (“3 sets of 115 kg × 5”), the records you set and your notes, each linking back to the workout. Runs and rides from Pocket Health stay in the Health card.', key: 'Token from Pocket Fitness → Settings → API & shortcuts', url: 'http://host.docker.internal:8240' },
  nutrition: { what: 'What you ate: calories against your budget, protein, carbs and fat, water against its goal, and each meal with its foods (“Breakfast · oats, banana, coffee — 520 kcal”) and your note for the day, linking back to the day in Pocket Nutrition. Meals logged on the day itself are on the timeline at their first food.', key: 'Token from Pocket Nutrition → Settings → API & shortcuts', url: 'http://host.docker.internal:8241' },
  blog: { what: 'Your writing: the posts you published that day, each linking to the post, the posts you began and have not published yet, and how many people read the blog and commented that day.', key: 'Token from Pocket Blog → Settings → API & shortcuts', url: 'http://host.docker.internal:8246' },
  chat: { what: 'Your chats: which conversations you were in that day and how busy they were, the plans people made (a day and a time someone suggested), and what was shared from your other apps, each linking back to the conversation or the message. The words of the messages stay in this card: the summary and the AI only hear which conversations, when the plans are for and what was shared.', key: 'Token from Pocket Chat → Settings → API & shortcuts', url: 'http://host.docker.internal:8247' },
  forms: { what: 'The answers to your forms: who answered which form and when, with each answer’s first line, linking to it in your Pocket Forms inbox, and the forms you opened for answers that day. The whole answers stay in Pocket Forms.', key: 'Token from Pocket Forms → Settings → API & shortcuts', url: 'http://host.docker.internal:8248' },
  crm: { what: 'Your deals: the deals you added, won or lost, the talks you had (calls, meetings, emails), the steps you ticked off and the next steps that were due, each linking to the deal in Pocket CRM. The notes on a deal stay in Pocket CRM: the summary and the AI only hear what happened to which deal.', key: 'Token from Pocket CRM → Settings → API & shortcuts', url: 'http://host.docker.internal:8249' },
  league: { what: 'Sport with friends: the games planned that day in your groups, with your answer (in, maybe, out or not yet) and how many are in, and the results you played — won, drawn or lost — each linking to the game in Pocket League. The groups’ chat stays in Pocket League.', key: 'Token from Pocket League → Settings → API & shortcuts', url: 'http://host.docker.internal:8250' },
  tables: { what: 'Your own small databases: the rows with a date on that day — a visit, a deadline, a delivery, a birthday — each with its table and which date it is, linking to the row in Pocket Tables. The rest of the row stays in Pocket Tables: the summary and the AI only hear the row’s name, its table and the time.', key: 'Token from Pocket Tables → Settings → API & shortcuts', url: 'http://host.docker.internal:8252' },
  trails: { what: 'Your hikes, walks, runs and rides: the outings planned or done that day — how far, how much up, how long and with whom — each linking to it in Pocket Trails and on the timeline at the time you set off; today an Outdoors card with who is out now and by when they want to be back, the next outing within a week and the ones done lately. The tracks, packing lists and your safety contact stay in Pocket Trails.', key: 'Token from Pocket Trails → Settings → API & shortcuts', url: 'http://host.docker.internal:8254' },
  booking: { what: 'The bookings people made with you: the ones taking place that day — when, which booking page, with whom, the ones that wait for you to confirm, and the meeting link or the place — each linking to it in Pocket Booking and on the timeline at its time, and, apart, the ones people booked that day. What they wrote when booking and their contact details stay in Pocket Booking.', key: 'Token from Pocket Booking → Settings → API & shortcuts', url: 'http://host.docker.internal:8279' },
  rentals: { what: 'The homes you rent out: the rent that came in, the leases that started or ended, repairs reported or done and the inspections that day, each linking to it in Pocket Rentals — and today a small card with the rent late or due today and the urgent repairs. Your tenants’ details and the books stay in Pocket Rentals.', key: 'Token from Pocket Rentals → Settings → API & shortcuts', url: 'http://host.docker.internal:8253' },
  voice: { what: 'Your voice memos: when you recorded them and how long they ran, what a journal memo said (its summary and your words), the others’ titles and summaries, and where each went — tasks, a calendar event, a note, an expense — each linking back to the memo. Memos still being written out come in with the next pull. The same connection can write out your dictation (Settings → AI).', key: 'Token from Pocket Voice → Settings → API & shortcuts', url: 'http://host.docker.internal:8237' },
  parcels: { what: 'Your deliveries: what arrived (and how long it took), what you sent, what you ordered, what waits at a pick-up point and what went wrong. Parcels only expected that day show in the card, not the summary.', key: 'Token from Pocket Parcels → Settings → API & shortcuts', url: 'http://host.docker.internal:8233' },
  wealth: { what: 'What you bought, sold or earned from your investments that day, and the values you updated (savings, pension, the flat).', key: 'Token from Pocket Wealth → Settings → API & shortcuts', url: 'http://host.docker.internal:8231' },
  still: { what: 'Breathing and meditation: minutes, practices, how calm you felt, lessons and milestones.', key: 'Token from Pocket Still → Settings → API & tokens', url: 'http://host.docker.internal:8206' },
  health: { what: 'Steps, sleep, workouts, resting heart rate, weight and the goals you met that day.', key: 'Token from Pocket Health → Settings → API & shortcuts', url: 'http://host.docker.internal:8199' },
  bookshelf: { what: 'Books being read, started or finished.', key: 'Token from Pocket Bookshelf → Settings → API', url: 'http://host.docker.internal:8171' },
  travel: { what: 'Which trip the day fell in, and which day of it.', key: 'Token from Pocket Travel → Settings → API', url: 'http://host.docker.internal:8174' },
  kitchen: { what: 'What was cooked.', key: 'Token from Pocket Kitchen → Settings → API & apps', url: 'http://host.docker.internal:8176' },
  garage: { what: 'Fill-ups and service records.', key: 'Token from Pocket Garage → Settings → API', url: 'http://host.docker.internal:8175' },
  weather: { what: 'The day’s weather at home, or where your location source says you were: from Pocket Weather (your home place there, your weather diary with your notes, today’s warnings) when it is connected through Pocket Core, otherwise straight from Open-Meteo for the home location under General.', key: 'no key needed', url: '' },
  podcasts: { what: 'Episodes and actual listening minutes recorded in Pocket Podcasts, including offline playback after it syncs.', key: 'Token from Pocket Podcasts → Settings → API tokens', url: 'http://pocket-podcasts:8080' },
  pinepods: { what: 'Podcast episodes played, with minutes per day. Episodes spread over several days count on each of them (from the day Pocket Day starts watching).', key: 'API key from PinePods → Settings → API keys', url: 'http://host.docker.internal:8136' },
  audiobookshelf: { what: 'Audiobooks you listened to, per title, with minutes — from Pocket Audiobooks, or Audiobookshelf’s sessions (its podcasts too). Sessions under a minute are ignored.', key: 'An admin API key (Settings → API Keys) so every user’s sessions are visible', url: 'http://host.docker.internal:13378', extra: 'Only these users (comma separated; empty = everyone)' },
  jellyseerr: { what: 'Films, shows and albums you asked for, and the ones that arrived — from Pocket Requests or Jellyseerr.', key: 'API key from Jellyseerr → Settings → General', url: 'http://host.docker.internal:5055' },
  forgejo: { what: 'Your pushes per repository: commits, the latest message, new repositories, tags and pull requests.', key: 'A read-only access token (Settings → Applications, scopes read:user + read:repository)', url: 'http://host.docker.internal:3000', extra: 'User name (empty = the token’s owner)' },
  nextcloud: { what: 'Tasks completed (every task list), events and contact birthdays, over CalDAV.', key: 'An app password (Personal settings → Security)', url: 'http://host.docker.internal:8080', extra: 'Nextcloud user name' },
  documents: { what: 'Documents added that day, with correspondent and type, each linking to the document in Pocket Documents.', key: 'Token from Pocket Documents → Settings → API tokens', url: 'http://host.docker.internal:8183' },
  puzzlecraft: { what: 'Puzzles you solved, who solved the ones you shared, escape rooms and hunts planned.', key: 'Token from Pocket Puzzlecraft → Settings → API & shortcuts', url: 'http://host.docker.internal:8266' },
  capsule: { what: 'Time capsules you started, sealed, opened or put something in, and the ones that open that day — never what is inside a sealed one.', key: 'Token from Pocket Capsule → Settings → API & shortcuts', url: 'http://host.docker.internal:8268' },
  math: { what: 'The maths notebooks you worked on, the answers you kept and the practice rounds done — yours and the children\'s.', key: 'Token from Pocket Math → Settings → API & shortcuts', url: 'http://host.docker.internal:8272' },
  karaoke: { what: 'The karaoke nights and the songs sung that day — who sang what, with the scores.', key: 'Token from Pocket Karaoke → Settings → API & shortcuts', url: 'http://host.docker.internal:8273' },
  cameras: { what: 'What your cameras saw that day — visitors, deliveries, vehicles, animals and doorbell rings, with the AI\'s sentence for each — and when the house was Away or Night, each linking to the event in Pocket Cameras.', key: 'Token from Pocket Cameras → Settings → API & shortcuts', url: 'http://host.docker.internal:8280' },
  printfarm: { what: 'What your 3D printers printed that day — done, failed or started — and the upkeep done.', key: 'Token from Pocket Print Farm → Settings → API & shortcuts', url: 'http://host.docker.internal:8274' },
  gamebuilder: { what: 'The games you started or worked on that day, and how often others played the ones you shared.', key: 'Token from Pocket Game Builder → Settings → API & shortcuts', url: 'http://host.docker.internal:8275' },
  sky: { what: 'Your nights out under the sky and what you saw, and the sky\'s events of the day: full and new Moon, eclipses, meteor showers, planets meeting.', key: 'Token from Pocket Sky → Settings → API & shortcuts', url: 'http://host.docker.internal:8277' },
  invoicing: { what: 'Invoices issued and payments received, with amounts.', key: 'Token from Pocket Invoicing → Settings → API', url: 'http://host.docker.internal:8168' },
  split: { what: 'Shared expenses dated that day, across every group.', key: 'Token from Pocket Split → Settings → API', url: 'http://host.docker.internal:8172' },
  tasks: { what: 'Tasks completed on each day.', key: 'Token from Pocket Tasks → Settings → API tokens', url: 'http://pocket-tasks:8080' },
  inventory: { what: 'Things added, used up or restocked.', key: 'Token from Pocket Inventory → Settings → API tokens', url: 'http://host.docker.internal:8170' },
  birthdays: { what: 'Birthdays and anniversaries that fall on each day, from your contacts, with the age they turn.', key: 'Token from Pocket Contacts → Settings → API tokens', url: 'http://host.docker.internal:8191' },
  projects: { what: 'Your work on issues: what you created, moved, commented and tracked, the commits and pull requests that landed on them, and project updates — one line per issue, each opening in Pocket Projects.', key: 'Token from Pocket Projects → Settings → API tokens', url: 'http://host.docker.internal:8196' },
}

function Sources() {
  const { f, setF, save, busy } = useSettingsForm()
  const { toast } = useToast()
  const [test, setTest] = useState<Record<string, string>>({})
  const { data: status, reload } = useAsync(() => api.get<{ backfill: BackfillStatus; configured: string[]; days_with_facts: number; first: string; last: string }>(`${V1}/facts/status`), [])
  useEffect(() => { if (!status?.backfill.running) return; const t = setInterval(reload, 2000); return () => clearInterval(t) }, [status?.backfill.running, reload])
  if (!f) return <Loading />
  const run = async (which: string, src: Source) => {
    setTest(t => ({ ...t, [which]: 'testing…' }))
    try { const r = await api.post<{ ok: boolean; message?: string; error?: string }>(`${V1}/integrations/test`, { which, url: src.url, key: src.key, extra: src.extra }); setTest(t => ({ ...t, [which]: r.ok ? `✓ ${r.message}` : `✕ ${r.error}` })) } catch (e) { setTest(t => ({ ...t, [which]: `✕ ${(e as Error).message}` })) }
  }
  const stat = (which: string) => <TestResult text={test[which]} />
  const upd = (name: string, patch: Partial<Source>) => setF({ ...f, sources: { ...f.sources, [name]: { ...f.sources[name], ...patch } } as SettingsT['sources'] })
  const saveSource = (name: string, patch: Partial<Source>) => save({ sources: { ...withoutModes(f.sources), [name]: { ...f.sources[name], mode: undefined, ...patch } } as SettingsT['sources'] })
  const backfill = async (force: boolean) => {
    try { const r = await api.post<{ ok: boolean; error?: string }>(`${V1}/facts/backfill`, { force }); toast(r.ok ? 'Backfill started' : r.error || 'failed', r.ok ? 'ok' : 'err'); reload() } catch (e) { toast((e as Error).message, 'err') }
  }
  const bf = status?.backfill
  const core = !!f.core_connected
  const title = (name: SourceName) => name === 'dawarich' ? <>Location <span className="muted">— where you were</span></> : name === 'jellyseerr' ? <>Requests <span className="muted">— what you asked for</span></> : name === 'jellystat' ? <>Watched <span className="muted">— films and episodes</span></> : <>{SOURCE_APP[name]} <span className="muted">— {SOURCE_LABEL[name].toLowerCase()}</span></>
  const testBtn = (name: SourceName, src: Source) => <><button type="button" className="btn sm" onClick={() => run(name, src)}>Test connection</button>{stat(name)}</>
  return (
    <div className="stack loose">
      <Section title="Pulling the days" icon="refresh" actions={bf?.running ? <span className="badge cat">running</span> : undefined}
        sub={<>Most sources refresh today and yesterday every 30 minutes, then keep older days as recorded. Pocket Podcasts checks for new listening every minute, including late uploads for older days. {status ? <>{status.days_with_facts} days have facts{status.first ? ` (${status.first} → ${status.last})` : ''}.</> : null}</>}>
        <div className="set-backfill">
          {bf?.running && <div className="progress"><div style={{ width: `${bf.total ? bf.done / bf.total * 100 : 0}%` }} /><span className="small muted">{bf.done}/{bf.total} · {bf.current}</span></div>}
          <p className="muted small" style={{ margin: 0 }}>The sources are yours: what you connect here is pulled with your own accounts and only ever shows up in your journal. The Pocket apps can come through Pocket Core, as you, with nothing to paste; so can the other services (Immich, Maloja, Dawarich…), with your own account there from Pocket Core.</p>
          {!core && <CoreHint />}
          <div className="row wrap"><button type="button" className="btn sm" onClick={() => backfill(false)} disabled={bf?.running}><Icon name="download" size={14} />Backfill missing days ({f.backfill_days} back)</button><button type="button" className="btn ghost sm" onClick={() => backfill(true)} disabled={bf?.running} title="Re-fetch even days that already have facts"><Icon name="refresh" size={14} />Re-pull everything</button></div>
        </div>
      </Section>
      {f.source_names.map(name => {
        const src = f.sources[name]
        if (!src) return null
        if (!isBuiltin(name)) {
          // a source an app brought itself: Day has no help text, URL or key for it, only the app's own words and a switch
          const info = sourceInfo(name)
          const what = info.what ? `${info.what.replace(/[.\s]+$/, '')}. ${info.app} was` : `What ${info.app} says happened on your day. It was`
          return <Section key={name} source={name} title={<>{info.app} <span className="muted">— {info.label.toLowerCase()}</span></>} sub={`${what} found through Pocket Core: there is nothing to set up here.`} actions={connBadge(src.enabled ? 'core' : 'off', src.via)}>
            <BroughtConnection app={info.app} src={src} onSwitch={on => saveSource(name, { enabled: on })}
              test={<><button type="button" className="btn sm" onClick={() => run(`app:${name}`, src)}>Test connection</button>{stat(`app:${name}`)}</>} />
          </Section>
        }
        const help = SOURCE_HELP[name]
        if (src.pocket) return <Section key={name} source={name} title={title(name)} sub={help.what} actions={connBadge(src.mode || 'off', src.via)}>
          <Connection app={src.app || SOURCE_APP[name]} mode={src.mode || 'off'} via={src.via} detail={src.detail || ''} core={core} hasToken={!!src.key || !!src.url}
            onMode={m => saveSource(name, { mode: m })} onDisconnect={() => saveSource(name, { url: '', key: '', public_url: '' })}
            test={testBtn(name, src)}
            direct={<>
              <div className="two-col tight">
                <Field label="URL" help={name === 'firefly' ? 'Pocket Money’s URL followed by /firefly. Inside Docker use http://host.docker.internal:PORT.' : 'Inside Docker use http://host.docker.internal:PORT or the service name.'}><input value={src.url} onChange={e => upd(name, { url: e.target.value })} placeholder={help.url} /></Field>
                <Field label="API token" help={help.key}><input value={src.key} onChange={e => upd(name, { key: e.target.value })} autoComplete="off" /></Field>
              </div>
              <Field label="Public URL (optional)" help="What the browser opens for the open-in-app links when the URL above is internal."><input value={src.public_url} onChange={e => upd(name, { public_url: e.target.value })} placeholder="https://…" /></Field>
            </>} />
        </Section>
        if (src.service) {
          // Non-credential settings (user filters, the Forgejo user) apply in every mode; the Nextcloud user name is part of the credential.
          const credExtra = name === 'nextcloud'
          const extraField = help.extra && !credExtra ? <Field label={help.extra}><input value={src.extra} onChange={e => upd(name, { extra: e.target.value })} /></Field> : null
          return <Section key={name} source={name} title={title(name)} sub={help.what} actions={src.location ? locationBadge(src.location, src.mode || 'off', src.via) : src.music ? musicBadge(src.music, src.mode || 'off', src.via) : src.audiobooks ? booksBadge(src.audiobooks, src.mode || 'off', src.via) : src.requests ? requestsBadge(src.requests, src.mode || 'off', src.via) : src.watch ? watchBadge(src.watch, src.mode || 'off', src.via) : connBadge(src.mode || 'off', src.via)}>
            {src.location && <LocationChoice loc={src.location} core={core} onPick={p => saveSource(name, { provider: p })} test={testBtn('movement' as SourceName, src)} />}
            {src.music && <MusicChoice mus={src.music} core={core} onPick={p => saveSource(name, { provider: p })} test={testBtn('music' as SourceName, src)} />}
            {src.audiobooks && <BooksChoice bk={src.audiobooks} core={core} onPick={p => saveSource(name, { provider: p })} test={testBtn('audiobooks' as SourceName, src)} />}
            {src.requests && <RequestsChoice rq={src.requests} core={core} onPick={p => saveSource(name, { provider: p })} test={testBtn('requests' as SourceName, src)} />}
            {src.watch && <WatchChoice wt={src.watch} core={core} onPick={p => saveSource(name, { provider: p })} test={testBtn('watch' as SourceName, src)} />}
            {/* One source, one card: while Pocket Movement (or Pocket Music) answers, Dawarich's (Maloja's) connection stays out of the way. */}
            {!(src.location?.provider === 'movement' && src.location.movement_via) && !(src.music?.provider === 'music' && src.music.music_via) && !(src.audiobooks?.provider === 'audiobooks' && src.audiobooks.books_via) && !(src.requests?.provider === 'requests' && src.requests.requests_via) && !(src.watch?.provider === 'watch' && src.watch.watch_via) && <Connection app={src.app || SOURCE_APP[name]} mode={src.mode || 'off'} via={src.via} detail={src.detail || ''} core={core} hasToken={!!src.key || !!src.url}
              service keySource={src.key_source || ''} keyless={!src.needs_key}
              onMode={m => saveSource(name, { mode: m })} onDisconnect={() => saveSource(name, { url: '', key: '', public_url: '', ...(credExtra ? { extra: '' } : {}) })}
              extra={extraField ? <><div className="two-col tight">{extraField}</div><div><button type="button" className="btn sm" onClick={() => saveSource(name, { extra: src.extra })} disabled={busy}>Save</button></div></> : undefined}
              test={testBtn(name, src)}
              direct={<>
                <div className={credExtra ? 'three-col tight' : 'two-col tight'}>
                  <Field label="URL" help="Inside Docker use http://host.docker.internal:PORT or the service name."><input value={src.url} onChange={e => upd(name, { url: e.target.value })} placeholder={help.url} /></Field>
                  {src.needs_key && <Field label={name === 'nextcloud' ? 'App password' : 'API key / token'} help={help.key}><input value={src.key} onChange={e => upd(name, { key: e.target.value })} autoComplete="off" /></Field>}
                  {credExtra && <Field label={help.extra || 'User name'}><input value={src.extra} onChange={e => upd(name, { extra: e.target.value })} /></Field>}
                </div>
                <Field label="Public URL (optional)" help="What the browser opens for the open-in-app links when the URL above is internal."><input value={src.public_url} onChange={e => upd(name, { public_url: e.target.value })} placeholder="https://…" /></Field>
              </>} />}
          </Section>
        }
        const wx: WeatherState = src.weather || { via: '', home: !!(f.home_lat || f.home_lon) }
        return <Section key={name} source={name} title={<>Weather <span className="muted">— the day’s weather</span></>} sub={help.what}
          actions={weatherBadge(src.enabled, wx)}>
          <WeatherFrom wx={wx} core={core} on={src.enabled} />
          <SettingRow title="Pull the weather" help={!wx.via && !wx.home ? 'Set the home location under General first, or connect Pocket Weather.' : 'Saved with “Save sources” below.'}>
            <Switch checked={src.enabled} onChange={v => upd(name, { enabled: v })} label="Pull the weather" />
          </SettingRow>
          <div className="row"><button type="button" className="btn sm" onClick={() => run(name, src)} disabled={!wx.via && !wx.home && !core}>Test</button>{stat(name)}</div>
        </Section>
      })}
      <div className="row wrap"><button type="button" className="btn primary" onClick={() => save()} disabled={busy}>Save sources</button><span className="muted small">A newly connected source is pulled for today on the next tick; use Backfill for the past.</span></div>
    </div>
  )
}

// Connection is how Day reaches one Pocket app or service for you: through
// Pocket Core (as you, nothing to paste), with your own URL and token, or not
// at all. A service through Pocket Core says whose key it comes with; extra
// holds its settings that are not credentials (shown in every mode but off).
// On a box with Pocket Core, Direct is advanced: the switch is Pocket Core |
// Off and Direct sits behind a small link, unless you are on Direct already
// (your current mode is never hidden).
function Connection({ app, mode, via, detail, core, onMode, onDisconnect, hasToken, test, direct, service, keySource, keyless, extra }: {
  app: string; mode: ConnMode; via: string; detail: string; core: boolean; onMode: (m: ConnMode) => void; onDisconnect: () => void
  hasToken: boolean; test: React.ReactNode; direct: React.ReactNode
  service?: boolean; keySource?: string; keyless?: boolean; extra?: React.ReactNode
}) {
  // Pocket Core saved earlier on an app that is not connected to one: nothing is read, say so.
  const stranded = !core && mode === 'core'
  if (stranded) mode = 'off'
  const ok = via !== ''
  const [advanced, setAdvanced] = useState(mode === 'direct')
  const showDirect = !core || mode === 'direct' || advanced
  const cred = keyless ? 'URL' : service ? 'URL and key' : 'URL and token'
  const whose = keySource === 'personal' ? (keyless ? ' (your own entry)' : ' (your own key)') : keySource === 'box' ? (keyless ? " (the box's address)" : " (the box's key)") : ''
  const coreLine = service
    ? `Connected through Pocket Core${whose}. Nothing to fill in; switch it off for yourself in Pocket Core → Settings → Apps acting for me.`
    : 'Connected through Pocket Core, as you. Nothing to fill in; switch it off for yourself in Pocket Core → Settings → Apps acting for me.'
  const line = stranded ? `Pocket Core was chosen, but this app is not connected to one, so Day does not read ${app}. Use Direct with your own ${cred}.`
    : mode === 'off' ? `Off: Day does not read ${app}.`
    : mode === 'core' ? (ok ? coreLine : `Not connected: ${detail}.`)
    : (ok ? `Direct connection with your own ${app} ${cred}; use Test connection to check it.` : `Not connected: ${detail || `add the ${cred}`}.`)
  return (
    <div className="conn-block">
      <div className="conn-mode">
        <Segmented size="sm" value={mode} onChange={m => onMode(m as ConnMode)} options={[
          { value: 'core', label: 'Pocket Core', disabled: !core, title: core ? 'Through Pocket Core: per person, nothing to paste' : 'Needs Pocket Core' },
          ...(showDirect ? [{ value: 'direct', label: 'Direct', title: `Your own ${cred}` }] : []),
          { value: 'off', label: 'Off' },
        ]} />
      </div>
      {!core && <p className="core-hint">Pocket Core is greyed out: it needs Pocket Core (see the note at the top).</p>}
      {!showDirect && <button type="button" className="conn-advanced" onClick={() => setAdvanced(true)}>Advanced: connect directly with a URL{keyless ? '' : ' and key'}</button>}
      <div className={`conn-status ${mode === 'off' ? '' : ok ? 'ok' : 'bad'}`}><span className="dot" />{line}</div>
      {mode === 'direct' && <>
        {direct}
        <div className="row wrap">{test}{hasToken && <button type="button" className="btn sm ghost danger-text" onClick={onDisconnect} title="Remove the saved URL and token">Disconnect</button>}</div>
      </>}
      {mode === 'core' && <div className="row wrap">{test}</div>}
      {mode !== 'off' && extra}
    </div>
  )
}

// BroughtConnection is the connection of a source an app brought itself: it
// comes through Pocket Core only, as you, so there is no Direct mode and
// nothing to paste. You can switch it off for yourself here.
function BroughtConnection({ app, src, onSwitch, test }: { app: string; src: Source; onSwitch: (on: boolean) => void; test: React.ReactNode }) {
  const ok = src.via !== ''
  const line = !src.enabled ? `Off: Day does not read ${app}.`
    : ok ? 'Connected through Pocket Core, as you. Nothing to fill in; switch it off for yourself here or in Pocket Core → Settings → Apps acting for me.'
    : `Not connected: ${src.detail || 'the link is off in Pocket Core'}.`
  return (
    <div className="conn-block">
      <div className="conn-mode">
        <Segmented size="sm" value={src.enabled ? 'core' : 'off'} onChange={m => onSwitch(m === 'core')} options={[
          { value: 'core', label: 'Pocket Core', title: 'Through Pocket Core: per person, nothing to paste' },
          { value: 'off', label: 'Off' },
        ]} />
      </div>
      <div className={`conn-status ${!src.enabled ? '' : ok ? 'ok' : 'bad'}`}><span className="dot" />{line}</div>
      {src.enabled && <div className="row wrap">{test}</div>}
    </div>
  )
}

// The words every Core-only choice shows while this app is not connected to a Pocket Core.
function CoreHint({ what = 'This choice' }: { what?: string }) {
  return <p className="core-hint">{what} needs Pocket Core. Pocket Core connects your Pocket apps to each other and to your services: one sign-in for everyone, each person's own accounts, nothing to copy or paste. Set CORE_URL to connect this app. <a href="https://github.com/abjelosevic88/pocket-homelab-core" target="_blank" rel="noreferrer">Learn more</a></p>
}

// LocationChoice is where the location source's days come from: Pocket
// Movement (the person's own location history, through Pocket Core only) or
// Dawarich (its connection below). While Movement is chosen, a connected
// Dawarich fills in when Movement does not answer.
function LocationChoice({ loc, core, onPick, test }: { loc: LocationState; core: boolean; onPick: (p: 'movement' | 'dawarich') => void; test: React.ReactNode }) {
  const movement = loc.provider === 'movement'
  const fill = loc.dawarich_via ? ' If it ever does not answer, your Dawarich fills in.' : ''
  const line = movement
    ? (loc.movement_via ? `Your days come from Pocket Movement, as you, through Pocket Core.${fill}` : `Pocket Movement is not connected: ${loc.movement_detail || 'unknown'}.${loc.dawarich_via ? ' Dawarich below fills in meanwhile.' : ''}`)
    : !core && loc.choice === 'movement' ? 'Pocket Movement was chosen, but this app is not connected to a Pocket Core, so your days come from Dawarich below.'
    : `Your days come from Dawarich${loc.dawarich_via ? '' : ' once its connection below works'}.`
  const ok = movement ? !!loc.movement_via : !!loc.dawarich_via
  return (
    <div className="loc-block">
      <span className="lbl">Where you were, from</span>
      <div className="conn-mode">
        <Segmented size="sm" label="Location source" value={loc.provider} onChange={p => onPick(p as 'movement' | 'dawarich')} options={[
          { value: 'movement', label: 'Pocket Movement', disabled: !core, title: core ? 'Your own location history, through Pocket Core' : 'Needs Pocket Core' },
          { value: 'dawarich', label: 'Dawarich', title: 'Dawarich, connected below' },
        ]} />
      </div>
      {!core && <CoreHint what="Pocket Movement" />}
      <div className={`conn-status ${ok ? 'ok' : 'bad'}`}><span className="dot" />{line}</div>
      {movement && <div className="row wrap">{test}</div>}
      {!(movement && loc.movement_via) && <span className="lbl">Dawarich connection{movement ? ' (filling in meanwhile)' : ''}</span>}
    </div>
  )
}

// MusicChoice is where the music source's days come from: Pocket Music (the
// person's own listening history, through Pocket Core only) or Maloja (its
// connection below). While Pocket Music is chosen, a connected Maloja fills in
// when it does not answer.
function MusicChoice({ mus, core, onPick, test }: { mus: MusicState; core: boolean; onPick: (p: 'music' | 'maloja') => void; test: React.ReactNode }) {
  const pocket = mus.provider === 'music'
  const fill = mus.maloja_via ? ' If it ever does not answer, your Maloja fills in.' : ''
  const line = pocket
    ? (mus.music_via ? `Your music comes from Pocket Music, as you, through Pocket Core.${fill}` : `Pocket Music is not connected: ${mus.music_detail || 'unknown'}.${mus.maloja_via ? ' Maloja below fills in meanwhile.' : ''}`)
    : !core && mus.choice === 'music' ? 'Pocket Music was chosen, but this app is not connected to a Pocket Core, so your music comes from Maloja below.'
    : `Your music comes from Maloja${mus.maloja_via ? '' : ' once its connection below works'}.`
  const ok = pocket ? !!mus.music_via : !!mus.maloja_via
  return (
    <div className="loc-block">
      <span className="lbl">What you listened to, from</span>
      <div className="conn-mode">
        <Segmented size="sm" label="Music source" value={mus.provider} onChange={p => onPick(p as 'music' | 'maloja')} options={[
          { value: 'music', label: 'Pocket Music', disabled: !core, title: core ? 'Your own listening history, through Pocket Core' : 'Needs Pocket Core' },
          { value: 'maloja', label: 'Maloja', title: 'Maloja, connected below' },
        ]} />
      </div>
      {!core && <CoreHint what="Pocket Music" />}
      <div className={`conn-status ${ok ? 'ok' : 'bad'}`}><span className="dot" />{line}</div>
      {pocket && <div className="row wrap">{test}</div>}
      {!(pocket && mus.music_via) && <span className="lbl">Maloja connection{pocket ? ' (filling in meanwhile)' : ''}</span>}
    </div>
  )
}

// BooksChoice is where the audiobooks source's days come from: Pocket Audiobooks
// (the person's own listening history, through Pocket Core only) or
// Audiobookshelf (its connection below), which fills in when Pocket
// Audiobooks does not answer.
function BooksChoice({ bk, core, onPick, test }: { bk: BooksState; core: boolean; onPick: (p: 'audiobooks' | 'audiobookshelf') => void; test: React.ReactNode }) {
  const pocket = bk.provider === 'audiobooks'
  const fill = bk.abs_via ? ' If it ever does not answer, your Audiobookshelf connection fills in.' : ''
  const line = pocket
    ? (bk.books_via ? `Your audiobooks come from Pocket Audiobooks, as you, through Pocket Core.${fill}` : `Pocket Audiobooks is not connected: ${bk.books_detail || 'unknown'}.${bk.abs_via ? ' Audiobookshelf below fills in meanwhile.' : ''}`)
    : !core && bk.choice === 'audiobooks' ? 'Pocket Audiobooks was chosen, but this app is not connected to a Pocket Core, so your audiobooks come from Audiobookshelf below.'
    : `Your audiobooks come from Audiobookshelf${bk.abs_via ? '' : ' once its connection below works'}.`
  const ok = pocket ? !!bk.books_via : !!bk.abs_via
  return (
    <div className="loc-block">
      <span className="lbl">What you listened to, from</span>
      <div className="conn-mode">
        <Segmented size="sm" label="Audiobooks source" value={bk.provider} onChange={p => onPick(p as 'audiobooks' | 'audiobookshelf')} options={[
          { value: 'audiobooks', label: 'Pocket Audiobooks', disabled: !core, title: core ? 'Your own listening history, through Pocket Core' : 'Needs Pocket Core' },
          { value: 'audiobookshelf', label: 'Audiobookshelf', title: 'Audiobookshelf, connected below' },
        ]} />
      </div>
      {!core && <CoreHint what="Pocket Audiobooks" />}
      <div className={`conn-status ${ok ? 'ok' : 'bad'}`}><span className="dot" />{line}</div>
      {pocket && <div className="row wrap">{test}</div>}
      {!(pocket && bk.books_via) && <span className="lbl">Audiobookshelf connection{pocket ? ' (filling in meanwhile)' : ''}</span>}
    </div>
  )
}

// RequestsChoice is where the requests source's days come from: Pocket
// Requests (the person's own films, shows and albums, through Pocket Core
// only) or Jellyseerr (its connection below), which fills in when Pocket
// Requests does not answer.
function RequestsChoice({ rq, core, onPick, test }: { rq: RequestsState; core: boolean; onPick: (p: 'requests' | 'jellyseerr') => void; test: React.ReactNode }) {
  const pocket = rq.provider === 'requests'
  const fill = rq.seerr_via ? ' If it ever does not answer, your Jellyseerr fills in.' : ''
  const line = pocket
    ? (rq.requests_via ? `Your requests come from Pocket Requests, as you, through Pocket Core.${fill}` : `Pocket Requests is not connected: ${rq.requests_detail || 'unknown'}.${rq.seerr_via ? ' Jellyseerr below fills in meanwhile.' : ''}`)
    : !core && rq.choice === 'requests' ? 'Pocket Requests was chosen, but this app is not connected to a Pocket Core, so your requests come from Jellyseerr below.'
    : `Your requests come from Jellyseerr${rq.seerr_via ? '' : ' once its connection below works'}.`
  const ok = pocket ? !!rq.requests_via : !!rq.seerr_via
  return (
    <div className="loc-block">
      <span className="lbl">What you asked for, from</span>
      <div className="conn-mode">
        <Segmented size="sm" label="Requests source" value={rq.provider} onChange={p => onPick(p as 'requests' | 'jellyseerr')} options={[
          { value: 'requests', label: 'Pocket Requests', disabled: !core, title: core ? 'Your own films, shows and albums, through Pocket Core' : 'Needs Pocket Core' },
          { value: 'jellyseerr', label: 'Jellyseerr', title: 'Jellyseerr, connected below' },
        ]} />
      </div>
      {!core && <CoreHint what="Pocket Requests" />}
      <div className={`conn-status ${ok ? 'ok' : 'bad'}`}><span className="dot" />{line}</div>
      {pocket && <div className="row wrap">{test}</div>}
      {!(pocket && rq.requests_via) && <span className="lbl">Jellyseerr connection{pocket ? ' (filling in meanwhile)' : ''}</span>}
    </div>
  )
}

// WatchChoice is where the watched source's days come from: Pocket Watch
// (the person's own Jellyfin history, through Pocket Core only) or Jellystat
// (its connection below), which fills in when Pocket Watch does not answer.
function WatchChoice({ wt, core, onPick, test }: { wt: WatchState; core: boolean; onPick: (p: 'watch' | 'jellystat') => void; test: React.ReactNode }) {
  const pocket = wt.provider === 'watch'
  const fill = wt.jellystat_via ? ' If it ever does not answer, your Jellystat fills in.' : ''
  const line = pocket
    ? (wt.watch_via ? `What you watched comes from Pocket Watch, as you, through Pocket Core.${fill}` : `Pocket Watch is not connected: ${wt.watch_detail || 'unknown'}.${wt.jellystat_via ? ' Jellystat below fills in meanwhile.' : ''}`)
    : !core && wt.choice === 'watch' ? 'Pocket Watch was chosen, but this app is not connected to a Pocket Core, so what you watched comes from Jellystat below.'
    : `What you watched comes from Jellystat${wt.jellystat_via ? '' : ' once its connection below works'}.`
  const ok = pocket ? !!wt.watch_via : !!wt.jellystat_via
  return (
    <div className="loc-block">
      <span className="lbl">What you watched, from</span>
      <div className="conn-mode">
        <Segmented size="sm" label="Watched source" value={wt.provider} onChange={p => onPick(p as 'watch' | 'jellystat')} options={[
          { value: 'watch', label: 'Pocket Watch', disabled: !core, title: core ? 'Your own Jellyfin history, through Pocket Core' : 'Needs Pocket Core' },
          { value: 'jellystat', label: 'Jellystat', title: 'Jellystat, connected below' },
        ]} />
      </div>
      {!core && <CoreHint what="Pocket Watch" />}
      <div className={`conn-status ${ok ? 'ok' : 'bad'}`}><span className="dot" />{line}</div>
      {pocket && <div className="row wrap">{test}</div>}
      {!(pocket && wt.watch_via) && <span className="lbl">Jellystat connection{pocket ? ' (filling in meanwhile)' : ''}</span>}
    </div>
  )
}

const watchBadge = (wt: WatchState, mode: ConnMode, via: string) => wt.provider === 'watch' && wt.watch_via
  ? <span className="badge ok">Pocket Watch</span>
  : wt.provider === 'watch' && via ? <span className="badge warn">Jellystat (fallback)</span>
  : connBadge(mode, via)

const requestsBadge = (rq: RequestsState, mode: ConnMode, via: string) => rq.provider === 'requests' && rq.requests_via
  ? <span className="badge ok">Pocket Requests</span>
  : rq.provider === 'requests' && via ? <span className="badge warn">Jellyseerr (fallback)</span>
  : connBadge(mode, via)

const booksBadge = (bk: BooksState, mode: ConnMode, via: string) => bk.provider === 'audiobooks' && bk.books_via
  ? <span className="badge ok">Pocket Audiobooks</span>
  : bk.provider === 'audiobooks' && via ? <span className="badge warn">Audiobookshelf (fallback)</span>
  : connBadge(mode, via)

const musicBadge = (mus: MusicState, mode: ConnMode, via: string) => mus.provider === 'music' && mus.music_via
  ? <span className="badge ok">Pocket Music</span>
  : mus.provider === 'music' && via ? <span className="badge warn">Maloja (fallback)</span>
  : connBadge(mode, via)

const locationBadge = (loc: LocationState, mode: ConnMode, via: string) => loc.provider === 'movement' && loc.movement_via
  ? <span className="badge ok">Pocket Movement</span>
  : loc.provider === 'movement' && via ? <span className="badge warn">Dawarich (fallback)</span>
  : connBadge(mode, via)

const weatherBadge = (on: boolean, wx: WeatherState) => !on ? <span className="badge">off</span>
  : wx.via ? <span className="badge ok">Pocket Weather</span>
  : wx.home ? <span className="badge ok">Open-Meteo</span>
  : <span className="badge">set a home location</span>

// WeatherFrom says where the weather comes from: Pocket Weather through
// Pocket Core while the Day → Pocket Weather link is on (greyed out without
// Pocket Core, never hidden), else straight from Open-Meteo for the home
// location under General, which also fills in if Pocket Weather is not there.
function WeatherFrom({ wx, core, on }: { wx: WeatherState; core: boolean; on: boolean }) {
  const pocketLine = !core ? 'Pocket Weather: needs Pocket Core.'
    : wx.via ? 'From Pocket Weather, as you, through Pocket Core: your home place there, your weather diary with your notes, and today’s warnings.'
    : !on ? 'Pocket Weather: the weather is switched off below.'
    : `Pocket Weather is not connected: ${wx.detail || 'switch on the Day → Pocket Weather link in Pocket Core'}.`
  const directLine = wx.home
    ? (wx.via ? 'Straight from Open-Meteo for your home location: fills in if Pocket Weather is ever not there.' : 'Straight from Open-Meteo for your home location (General).')
    : 'Straight from Open-Meteo: set a home location under General first.'
  return (
    <div className="loc-block">
      <span className="lbl">The weather, from</span>
      <div className={`conn-status ${!core ? 'off' : wx.via ? 'ok' : on ? 'bad' : ''}`}><span className="dot" />{pocketLine}</div>
      {!core && <CoreHint what="Pocket Weather" />}
      <div className={`conn-status ${wx.via ? 'off' : wx.home && on ? 'ok' : 'bad'}`}><span className="dot" />{directLine}</div>
    </div>
  )
}

const connBadge = (mode: ConnMode, via: string) => mode === 'off' ? <span className="badge">off</span>
  : via ? <span className="badge ok">{via === 'core' ? 'Pocket Core' : 'direct'}</span>
  : <span className="badge warn">not connected</span>

function Notify() {
  const { f, setF, save, busy } = useSettingsForm()
  const { toast } = useToast()
  const [test, setTest] = useState('')
  if (!f) return <Loading />
  const run = async () => {
    setTest('testing…')
    try { const r = await api.post<{ ok: boolean; message?: string; error?: string }>(`${V1}/integrations/test`, { which: 'notify', url: f.notify_url, format: f.notify_format }); setTest(r.ok ? `✓ ${r.message}` : `✕ ${r.error}`) } catch (e) { setTest(`✕ ${(e as Error).message}`) }
  }
  const send = async (which: 'evening' | 'morning' | 'weekly') => { try { const r = await api.post<{ ok: boolean; sent: number; error?: string }>(`${V1}/notify/run`, { which }); toast(r.ok ? (r.sent ? 'Sent' : 'Nothing to send') : r.error || 'failed', r.ok ? 'ok' : 'err') } catch (e) { toast((e as Error).message, 'err') } }
  const hours = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00` }))
  return (
    <div className="stack loose">
      <Section title="Where to send" icon="bell" actions={<span className={`badge ${f.notify_configured ? 'ok' : ''}`}>{f.notify_configured ? 'connected' : 'not set'}</span>}
        sub={<>Apprise gateway (<code>…/notify/&lt;key&gt;</code>), an ntfy topic URL, or any webhook that takes JSON.</>}>
        <SettingRow title="URL" stack><input value={f.notify_url} onChange={e => setF({ ...f, notify_url: e.target.value })} placeholder="http://apprise:8000/notify/day" /></SettingRow>
        <SettingRow title="Format"><Segmented value={f.notify_format} onChange={v => setF({ ...f, notify_format: v })} options={[{ value: 'apprise', label: 'Apprise' }, { value: 'ntfy', label: 'ntfy' }, { value: 'json', label: 'JSON' }]} size="sm" /></SettingRow>
        <SettingRow title="Check it" help="Sends a test message to the URL above (before saving)."><button type="button" className="btn sm" onClick={run} disabled={!f.notify_url}><Icon name="mail" size={14} />Send a test</button><TestResult text={test} /></SettingRow>
      </Section>
      <Section title="When" icon="clock">
        <SettingRow title="Evening" help={<>“{f.prompt}” with the day's numbers, unless the day is already written.</>}><Switch checked={f.notify_evening} onChange={v => setF({ ...f, notify_evening: v })} label="Evening push" /></SettingRow>
        <SettingRow title="Evening hour"><Select value={String(f.evening_hour)} onChange={v => setF({ ...f, evening_hour: Number(v) })} options={hours} /></SettingRow>
        <SettingRow title="Morning" help="Yesterday in one line and “on this day” from earlier years."><Switch checked={f.notify_morning} onChange={v => setF({ ...f, notify_morning: v })} label="Morning push" /></SettingRow>
        <SettingRow title="Morning hour"><Select value={String(f.morning_hour)} onChange={v => setF({ ...f, morning_hour: Number(v) })} options={hours} /></SettingRow>
      </Section>
      <div className="row wrap">
        <button type="button" className="btn primary" onClick={() => save()} disabled={busy}>Save changes</button>
        <button type="button" className="btn" onClick={() => send('evening')} disabled={!f.notify_configured}><Icon name="moon" size={15} />Send evening now</button>
        <button type="button" className="btn" onClick={() => send('morning')} disabled={!f.notify_configured}><Icon name="sun" size={15} />Send morning now</button>
        {f.ai_configured && <button type="button" className="btn" onClick={() => send('weekly')} disabled={!f.notify_configured}><Icon name="book" size={15} />Send week story now</button>}
      </div>
    </div>
  )
}

const AI_MODELS = ['gpt-5.4-mini', 'gpt-5.4', 'gpt-5.4-nano', 'gpt-5.5', 'gpt-4.1-mini', 'gpt-4o-mini']
const FEATURE_LABEL: Record<string, string> = { draft: 'Draft my day', question: "Tonight's question", suggest: 'Suggest highlight & tags', dictation: 'Dictation', 'story-week': 'Week stories', 'story-month': 'Month stories', 'story-year': 'Year stories', ask: 'Ask (answers)', 'ask-plan': 'Ask (planning)' }

// KeyNote: Pocket AI does the app's own work (the evening push's question,
// the Sunday story) only on the person's Anthropic API key; what they ask for
// on the day page works without one.
function KeyNote({ url }: { url?: string }) {
  return (
    <div className="callout info"><Icon name="info" size={15} /><span>
      The evening question in your notification and the Sunday story are made automatically, so they need an API key (Anthropic, OpenAI or Google) in Pocket AI.{' '}
      {url ? <a href={url} target="_blank" rel="noreferrer">Set it up →</a> : 'Set it up in Pocket AI → Settings → App defaults.'}
      {' '}Until then the evening notification comes with your usual question, and the question on the day page still works.
    </span></div>
  )
}

function AISettings() {
  const [showDictation, setShowDictation] = useState(false)
  const { f, setF, save, busy } = useSettingsForm()
  const [test, setTest] = useState('')
  const { data: usage } = useAsync(() => api.get<{ last_30_days: UsageRow[]; all_time: UsageRow[] }>(`${V1}/ai/usage`), [])
  const { data: key } = useAsync(() => api.get<{ pocket: boolean; api_key?: boolean; setup_url?: string }>(`${V1}/ai/key`), [])
  if (!f) return <Loading />
  const run = async () => {
    setTest('testing…')
    try { const r = await api.post<{ ok: boolean; message?: string; error?: string }>(`${V1}/integrations/test`, { which: 'ai', url: f.ai_base_url, key: f.ai_key, extra: f.ai_model }); setTest(r.ok ? `✓ ${r.message}` : `✕ ${r.error}`) } catch (e) { setTest(`✕ ${(e as Error).message}`) }
  }
  // Who writes out dictation: Pocket Voice (on the box) when Day may use it, else OpenAI.
  const dict = f.dictation || { provider: f.ai_transcribe_configured ? 'openai' : '' }
  const voiceOff = dict.detail ? ` Pocket Voice does not, because ${dict.detail}.` : ''
  const dictLine = dict.provider === 'voice'
    ? `Dictation is written out by Pocket Voice on your server${dict.via === 'direct' ? ', with your own Pocket Voice URL and token (Settings → Sources)' : ', through Pocket Core'}, with the speech settings you chose there. Nothing is kept.`
    : !f.core_connected
      ? (dict.provider === 'openai' ? 'Dictation is written out by OpenAI with your key.' : 'Dictation is off: add your OpenAI key below.')
      : `${dict.provider === 'openai' ? 'Dictation is written out by OpenAI with your key.' : 'Dictation is off.'}${voiceOff} ${dict.mode === 'direct'
        ? 'To have it written out on your server, add the Pocket Voice URL and token under Settings → Sources, or switch Pocket Voice to Pocket Core there.'
        : 'To have it written out on your server, switch on the Day → Pocket Voice “Write out speech on this server” link in Pocket Core → Links (new links arrive switched off).'}`
  const tot = (rows: UsageRow[] = []) => rows.reduce((a, r) => ({ calls: a.calls + r.calls, p: a.p + r.prompt_tokens, c: a.c + r.completion_tokens }), { calls: 0, p: 0, c: 0 })
  const m30 = tot(usage?.last_30_days), all = tot(usage?.all_time)
  return (
    <div className="stack loose" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <Section title="AI provider" icon="sparkles" actions={<span className={`badge ${f.ai_configured ? 'ok' : ''}`}>{f.ai_configured ? 'connected' : 'not set'}</span>}
        sub="Automatic uses Pocket AI when its Core link is enabled. You can also choose your own OpenAI-compatible endpoint.">
        <div className="stack">
          <Field group label="Text generation" help="Automatic prefers your enabled Pocket AI connection. Without one, it uses your saved OpenAI settings."><Select ariaLabel="Text generation provider" value={f.ai_provider || 'auto'} onChange={v => { setF({ ...f, ai_provider: v }); setShowDictation(false) }} options={[{ value: 'auto', label: 'Automatic — prefer Pocket AI' }, { value: 'pocket', label: 'Pocket AI', disabled: !f.core_connected, hint: f.core_connected ? undefined : 'needs Pocket Core' }, { value: 'openai', label: 'OpenAI / compatible API' }]} /></Field>
          {!f.core_connected && <CoreHint what="Pocket AI" />}
          {!f.core_connected && f.ai_provider === 'pocket' && <p className="muted small">Pocket AI was chosen, but this app is not connected to a Pocket Core, so text generation is off. Choose OpenAI / compatible API, or Automatic.</p>}
          <p className="muted small" role="status">Saved selection: {f.ai_status?.detail}. Pocket AI uses your connected Claude account.</p>
          {f.ai_provider !== 'openai' && !!f.core_connected && <PocketModelSelect value={f.ai_pocket_model || ''} onChange={v => setF({ ...f, ai_pocket_model: v })} />}
          {f.ai_provider === 'openai' && <div className="stack">
            <Field label="OpenAI API key" help="platform.openai.com → API keys."><input value={f.ai_key} onChange={e => setF({ ...f, ai_key: e.target.value })} placeholder="sk-…" autoComplete="off" /></Field>
            <Field label="Model" help={`Default ${f.ai_default_model}: fast and cheap, good enough for every feature here.`}><input list="ai-models" value={f.ai_model} onChange={e => setF({ ...f, ai_model: e.target.value })} placeholder={f.ai_default_model} /><datalist id="ai-models">{AI_MODELS.map(m => <option key={m} value={m} />)}</datalist></Field>
            <Field label="Base URL (optional)"><input value={f.ai_base_url} onChange={e => setF({ ...f, ai_base_url: e.target.value })} placeholder="https://api.openai.com/v1" /></Field>
            <div className="row"><button type="button" className="btn sm" onClick={run} disabled={!f.ai_key}>Test key & model</button><TestResult text={test} /></div>
          </div>}
          <Field label="Write in" help="Empty = the language of your own entries."><input value={f.ai_language} onChange={e => setF({ ...f, ai_language: e.target.value })} placeholder="e.g. Serbian (Latin script)" /></Field>
        </div>
      </Section>
      <Section title="Dictation" icon="mic" actions={<span className={`badge ${dict.provider ? 'ok' : ''}`}>{dict.provider === 'voice' ? 'Pocket Voice' : dict.provider === 'openai' ? 'OpenAI' : 'not set'}</span>}
        sub="Speak an entry, a moment or a question and it is written out for you. Pocket Voice does it on your server when Day may use it; otherwise your OpenAI key does.">
        <div className="stack">
          <div className={`conn-status ${dict.provider === 'voice' ? 'ok' : ''}`} role="status"><span className="dot" />{dictLine}</div>
          {!f.core_connected && dict.provider !== 'voice' && <div className="conn-status off" aria-disabled="true"><span className="dot" />Pocket Voice can write out dictation on your server instead: through Pocket Core, or with its URL and token under Settings → Sources.</div>}
          {!f.core_connected && <CoreHint what="Pocket Voice for dictation" />}
          <div><button type="button" className="btn sm" aria-expanded={showDictation} aria-controls="dictation-settings" onClick={() => setShowDictation(v => !v)}>{showDictation ? 'Hide OpenAI dictation settings' : 'Configure OpenAI dictation'}</button>{dict.provider === 'voice' && <span className="muted small"> Used only while Pocket Voice is not connected for dictation.</span>}</div>
          {showDictation && <div id="dictation-settings" className="stack">
            {f.ai_provider !== 'openai' && <>
              <Field label="OpenAI API key" help="platform.openai.com → API keys."><input value={f.ai_key} onChange={e => setF({ ...f, ai_key: e.target.value })} placeholder="sk-…" autoComplete="off" /></Field>
              <Field label="Base URL (optional)"><input value={f.ai_base_url} onChange={e => setF({ ...f, ai_base_url: e.target.value })} placeholder="https://api.openai.com/v1" /></Field>
            </>}
            <Field label="Dictation model"><input value={f.ai_transcribe_model} onChange={e => setF({ ...f, ai_transcribe_model: e.target.value })} placeholder={f.ai_default_transcribe} /></Field>
          </div>}
        </div>
      </Section>
      <Section title="Options" sub={<>What leaves the server: for the days a feature needs, a plain-text summary — places and stops, photo places and times, artists, shows, purchases, habits, workouts, meals, blog posts, which chats (never the messages), who answered your forms (each answer’s first line), what happened to your deals (never their notes), your games and results, the rows of your tables dated that day (their names), the rent in and repairs of your rentals, your outings outdoors (where, how far, with whom, when you will be back), your bookings (when, for what and with whom — never what they wrote or their contact details), books, dishes, weather, moods and tags, and your words when the last option is on. Never photos; while dictating, audio goes to Pocket Voice on your server, or to your OpenAI endpoint when Pocket Voice does not write it out. Text goes to the selected AI provider.</>}>
        <SettingRow title="Tonight's question" help="On the day page and in the evening push."><Switch checked={f.ai_question} onChange={v => setF({ ...f, ai_question: v })} label="Tonight's question" /></SettingRow>
        <SettingRow title="Week story on Sunday" help="Written at the evening hour every Sunday and pushed."><Switch checked={f.ai_weekly_story} onChange={v => setF({ ...f, ai_weekly_story: v })} label="Week story on Sunday" /></SettingRow>
        {key?.pocket && key.api_key === false && (f.ai_question || f.ai_weekly_story) && <KeyNote url={key.setup_url} />}
        <SettingRow title="Send what I wrote" help="Highlights, text and moments, not only the app data."><Switch checked={f.ai_send_text} onChange={v => setF({ ...f, ai_send_text: v })} label="Send what I wrote" /></SettingRow>
      </Section>
      <div className="row"><button type="button" className="btn primary" onClick={() => save()} disabled={busy}>Save changes</button></div>
      <Section title="What it does">
        <dl className="set-dl">
          <div><dt>Draft my day</dt><dd className="muted">A first-person draft from the facts, moments and pins — or only what your text is missing. You edit it.</dd></div>
          <div><dt>Tonight's question</dt><dd className="muted">One specific question about the day replaces the generic prompt, here and in the evening push.</dd></div>
          <div><dt>Suggest</dt><dd className="muted">A highlight, tags (from your own vocabulary) and a mood from what you wrote.</dd></div>
          <div><dt>Dictation</dt><dd className="muted">Speak the entry or a moment; it is written out (by Pocket Voice on your server when it can) and added.</dd></div>
          <div><dt>Stories</dt><dd className="muted">Week, month and year written up as a story — on the Calendar, the Year page and under Stories. A Sunday push with the week.</dd></div>
          <div><dt>Ask</dt><dd className="muted">“When was I last at the lake?” — answered from your days, with links to them.</dd></div>
        </dl>
      </Section>
      <Section title="Usage" icon="activity">
        {usage && (usage.all_time.length > 0 ? <>
          <div style={{ overflowX: 'auto' }}><table className="table compact">
            <thead><tr><th>Feature</th><th className="right">Calls</th><th className="right">Tokens in</th><th className="right">Tokens out</th></tr></thead>
            <tbody>{usage.last_30_days.map(r => <tr key={r.feature + r.model}><td>{FEATURE_LABEL[r.feature] || r.feature} <span className="muted small">{r.model}</span></td><td className="right">{r.calls}</td><td className="right">{r.prompt_tokens.toLocaleString()}</td><td className="right">{r.completion_tokens.toLocaleString()}</td></tr>)}</tbody>
          </table></div>
          <p className="muted small mt-sm" style={{ margin: '8px 0 0' }}>Last 30 days: {m30.calls} calls, {(m30.p + m30.c).toLocaleString()} tokens. All time: {all.calls} calls, {(all.p + all.c).toLocaleString()} tokens.</p>
        </> : <p className="muted" style={{ margin: 0 }}>Nothing used yet.</p>)}
      </Section>
    </div>
  )
}

function Users() {
  const { user, users, reloadMeta, status } = useApp()
  const { toast } = useToast()
  const [edit, setEdit] = useState<Partial<User> | null>(null)
  const [del, setDel] = useState<User | null>(null)
  const isAdmin = user?.role === 'admin'
  const run = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); await reloadMeta(); toast(msg) } catch (e) { toast((e as Error).message, 'err') } }
  return (
    <Section title="People on this box" actions={isAdmin && <button type="button" className="btn primary sm" onClick={() => setEdit({ role: 'member' })}><Icon name="plus" size={14} />Add person</button>}
      sub="Everything is per person: entries, moments, pins, stories, questions, the facts the connected apps know and the sources, AI key and notifications. Nobody, admins included, sees another account's journal. Admins manage accounts and the app title.">
      <div className="set-people">
        {users.map(u => (
          <div key={u.id} className="set-person">
            <Avatar name={u.name} email={u.email} size={34} />
            <div className="grow">
              <div className="set-person-name">{u.name || <span className="muted">—</span>}{u.id === user?.id && <span className="badge">you</span>}{u.role === 'admin' && <span className="badge accent">admin</span>}</div>
              <div className="muted small ellipsis">{u.email}</div>
            </div>
            {isAdmin && <span className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn ghost sm" onClick={() => setEdit(u)}>Edit</button>{u.id !== user?.id && <button type="button" className="btn ghost sm danger-text" onClick={() => setDel(u)}>Remove</button>}</span>}
          </div>
        ))}
      </div>
      {status?.auth_mode !== 'local' && <p className="muted small mt">Auth mode is <code>{status?.auth_mode}</code>: users are created automatically on first visit; passwords are not used here.</p>}
      {edit && <UserModal user={edit} local={status?.auth_mode === 'local'} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reloadMeta() }} />}
      {del && <Confirm confirmLabel="Remove" title={`Remove ${del.name || del.email}?`} message="Their account and their journal are deleted." onCancel={() => setDel(null)} onConfirm={() => { const d = del; setDel(null); run(() => api.del(`${V1}/users/${d.id}`), 'User removed') }} />}
    </Section>
  )
}

function UserModal({ user, local, onClose, onSaved }: { user: Partial<User>; local: boolean; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast()
  const [f, setF] = useState({ name: user.name || '', email: user.email || '', password: '', role: user.role || 'member' })
  const [busy, setBusy] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { if (user.id) await api.put(`${V1}/users/${user.id}`, f); else await api.post(`${V1}/users`, f); toast(user.id ? 'User saved' : 'User added'); onSaved() } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }
  return (
    <Modal title={user.id ? 'Edit person' : 'Add a person'} onClose={onClose} size="sm">
      <form onSubmit={save} className="stack">
        <Field label="Name"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoFocus required maxLength={60} /></Field>
        <Field label="Email" help="Used to sign in."><input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required /></Field>
        {local && <Field label={user.id ? 'New password (leave empty to keep)' : 'Password'} help="At least 8 characters."><input type="password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} minLength={user.id ? 0 : 8} required={!user.id} autoComplete="new-password" /></Field>}
        <Field group label="Role"><Segmented value={f.role} onChange={v => setF({ ...f, role: v })} options={[{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }]} /></Field>
        <div className="form-actions"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn primary" disabled={busy}>{user.id ? 'Save' : 'Add person'}</button></div>
      </form>
    </Modal>
  )
}

function Profile() {
  const { user, setUser, status } = useApp()
  const { toast } = useToast()
  const [f, setF] = useState({ name: user?.name || '', email: user?.email || '', current_password: '', new_password: '' })
  const [busy, setBusy] = useState(false)
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try { setUser(await api.put(`${V1}/auth/me`, f)); setF(x => ({ ...x, current_password: '', new_password: '' })); toast('Profile saved') } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }
  return (
    <form onSubmit={save} className="stack loose">
      <div className="set-profile">
        <Avatar name={user?.name} email={user?.email} size={56} />
        <div className="grow"><h3>{user?.name || user?.email}</h3><p className="muted small">{user?.email} · {user?.role}</p></div>
      </div>
      <Section title="You">
        <div className="stack">
          <Field label="Name"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Email"><input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
        </div>
      </Section>
      {status?.auth_mode === 'local' && <Section title="Password" sub="Leave empty to keep the current one."><div className="stack">
        <Field label="Current password"><input type="password" value={f.current_password} onChange={e => setF({ ...f, current_password: e.target.value })} autoComplete="current-password" /></Field>
        <Field label="New password" help="At least 8 characters."><input type="password" value={f.new_password} onChange={e => setF({ ...f, new_password: e.target.value })} autoComplete="new-password" /></Field>
      </div></Section>}
      <div className="row"><button type="submit" className="btn primary" disabled={busy}>Save changes</button></div>
    </form>
  )
}

function Tokens() {
  const { toast } = useToast()
  const { settings } = useApp()
  const { data, reload } = useAsync(() => api.get<APIToken[]>(`${V1}/tokens`), [])
  const [name, setName] = useState('')
  const [fresh, setFresh] = useState('')
  const [del, setDel] = useState<APIToken | null>(null)
  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    try { const r = await api.post<{ token: string }>(`${V1}/tokens`, { name: name || 'token' }); setFresh(r.token); setName(''); reload() } catch (e) { toast((e as Error).message, 'err') }
  }
  const base = settings?.base_url || window.location.origin
  return (
    <div className="stack loose">
      <Section title="Personal tokens" icon="key" sub={<>Use as <code>Authorization: Bearer &lt;token&gt;</code>. A token acts as you: it can read and write your journal, feed a Homepage widget (<code>GET /api/v1/dashboard</code>) or drive a phone shortcut. See <code>docs/api.md</code>.</>}>
        <form onSubmit={create} className="row mb"><input value={name} onChange={e => setName(e.target.value)} placeholder="Token name (e.g. iPhone shortcut)" /><button type="submit" className="btn primary"><Icon name="plus" size={15} />Create</button></form>
        {fresh && <div className="set-fresh mb"><div className="row"><Icon name="check-circle" size={16} /><b>Copy it now — it is shown once.</b></div><pre className="mono">{fresh}</pre></div>}
        {data && data.length > 0 ? (
          <table className="table compact">
            <thead><tr><th>Name</th><th>Prefix</th><th>Last used</th><th>Created</th><th /></tr></thead>
            <tbody>{data.map(t => <tr key={t.id}><td>{t.name}</td><td className="mono">{t.prefix}…</td><td className="muted">{t.last_used_at ? fmtDateTime(t.last_used_at) : 'never'}</td><td className="muted">{fmtDateTime(t.created_at)}</td><td className="right"><button type="button" className="btn ghost sm danger-text" onClick={() => setDel(t)}>Revoke</button></td></tr>)}</tbody>
          </table>
        ) : <p className="muted" style={{ margin: 0 }}>No tokens yet.</p>}
        {del && <Confirm confirmLabel="Revoke" title={`Revoke “${del.name}”?`} message="Anything using this token stops working immediately." onCancel={() => setDel(null)} onConfirm={async () => { await api.del(`${V1}/tokens/${del.id}`); setDel(null); reload() }} />}
      </Section>
      <Section title="Shortcuts & widgets" icon="smartphone" sub={<>Handy endpoints at <code>{base}/api/v1</code>:</>}>
        <dl className="set-dl">
          <div><dt><code>POST /moments</code></dt><dd className="muted"><code>{'{"text":"coffee with A.","kind":"note"}'}</code> — a Siri Shortcut or Raycast “add a moment”; time defaults to now</dd></div>
          <div><dt><code>POST /entries</code></dt><dd className="muted"><code>{'{"highlight":"…","text":"…","mood":4,"tags":"walk"}'}</code> — appends to today; <code>date</code> optional</dd></div>
          <div><dt><code>GET /today</code></dt><dd className="muted">today's page: your words, moments, pins and every fact</dd></div>
          <div><dt><code>GET /dashboard</code></dt><dd className="muted">streak, written today, photos / km / listens today — for Homepage</dd></div>
          <div><dt><code>GET /memories</code></dt><dd className="muted">this date in earlier years</dd></div>
          <div><dt><code>GET /export.md</code></dt><dd className="muted">the whole journal as Markdown</dd></div>
        </dl>
      </Section>
    </div>
  )
}

function Data() {
  const { user } = useApp()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const importJSON = async (file: File) => {
    setBusy(true)
    try { const r = await api.post<Record<string, number>>(`${V1}/import`, JSON.parse(await file.text())); toast('Imported: ' + (Object.entries(r).map(([k, v]) => `${v} ${k}`).join(', ') || 'nothing new')) } catch (e) { toast((e as Error).message, 'err') } finally { setBusy(false) }
  }
  return (
    <div className="stack loose">
      {user?.role === 'admin' && <Section title="Database backup" icon="database" sub="Admins only.">
        <p className="muted">A consistent copy of the SQLite database (<code>VACUUM INTO</code>): the whole box, every user's journal and facts. Restore by stopping the app and replacing <code>pocket-day.db</code> in the data directory. For your own journal only, use the export.</p>
        <a className="btn primary" href={`${V1}/backup`}><Icon name="download" size={15} />Download database</a>
      </Section>}
      <Section title="Export & import" icon="archive" sub="Your journal (entries, moments, pins) plus your facts as one JSON file, or the words alone as Markdown. Importing merges: entries by date (nothing is overwritten), moments and pins added when missing, facts only for days that have none.">
        <div className="row wrap">
          <a className="btn" href={`${V1}/export.json`}><Icon name="download" size={15} />Export JSON</a>
          <a className="btn" href={`${V1}/export.json?nofacts=1`}>JSON without facts</a>
          <a className="btn" href={`${V1}/export.md`}><Icon name="text" size={15} />Markdown</a>
          <label className="btn"><Icon name="upload" size={15} />{busy ? 'Importing…' : 'Import JSON…'}<input type="file" accept="application/json,.json" hidden onChange={e => e.target.files?.[0] && importJSON(e.target.files[0])} /></label>
        </div>
      </Section>
    </div>
  )
}

function About() {
  const { data, error } = useAsync(() => api.get<Record<string, unknown>>(`${V1}/settings/system`), [])
  if (error) return <div className="callout danger"><Icon name="alert" size={15} /><span>{error}</span></div>
  if (!data) return <Loading />
  const counts = (data.counts || {}) as Record<string, number>
  const tiles: [string, number | undefined, string][] = [['Entries', counts.entries, 'book-open'], ['Moments', counts.moments, 'clock'], ['Pins', counts.pins, 'star'], ['Days with facts', Number(data.days_with_facts) || 0, 'layers']]
  const rows: [string, React.ReactNode][] = [
    ['Version', <code key="v">{String(data.version)}</code>],
    ['Uptime', String(data.uptime)],
    ['Runtime', `${String(data.go)} · ${String(data.os)}/${String(data.arch)}`],
    ['Time zone', String(data.timezone)],
    ['Sign-in', String(data.auth_mode)],
    ['Database', <span key="db"><code>{String(data.db_path)}</code> · {fmtBytes(Number(data.db_bytes))}</span>],
    ['Rows', `${counts.facts ?? 0} facts${data.first_fact_day ? ` since ${String(data.first_fact_day)}` : ''} · ${counts.users ?? 0} users`],
  ]
  const live = (data.core as { live?: string } | undefined)?.live
  if (live === 'connected') rows.push(['Updates', 'At once, as things happen in your apps'])
  if (live === 'waiting') rows.push(['Updates', 'Every 30 minutes (Pocket Core is not sending changes right now)'])
  return (
    <div className="stack loose">
      <div className="set-about-hero">
        <img src="/favicon.svg" alt="" width={48} height={48} />
        <div>
          <h3>Pocket Day</h3>
          <p className="muted small">A journal that writes itself: one page per day with your own words on top and, underneath, what the other apps on the server already know about it — where you were, the photos, what played, what you watched, read, cooked and spent. One binary, one SQLite file, one volume.</p>
        </div>
      </div>
      <div className="set-stats">
        {tiles.map(([label, n, icon]) => (
          <div key={label} className="set-stat"><Icon name={icon} size={16} /><span className="set-stat-n tnum">{n ?? 0}</span><span className="set-stat-l">{label}</span></div>
        ))}
      </div>
      <Section title="This server">
        <dl className="set-dl">
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </Section>
      <p className="muted small" style={{ margin: 0 }}>Open source (MIT). Looking for a day? <Link to="/journal">Journal</Link> searches your words; <kbd>⌘K</kbd> anywhere. Sibling projects: Pocket Habits, Pocket Documents, Pocket Inventory, Pocket Bookshelf, Pocket Split, Pocket Clips, Pocket Travel, Pocket Garage, Pocket Kitchen.</p>
      <div className="row wrap">
        <button type="button" className="btn" onClick={() => window.dispatchEvent(new CustomEvent('pd:shortcuts'))}><Icon name="keyboard" size={15} />Keyboard shortcuts</button>
        <a className="btn" href="https://github.com/abjelosevic88/pocket-homelab-day" target="_blank" rel="noreferrer"><Icon name="external" size={15} />Project on GitHub</a>
      </div>
    </div>
  )
}
