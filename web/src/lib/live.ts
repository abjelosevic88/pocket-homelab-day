// What happens in the other apps reaches open tabs: the server says which of
// your days was pulled again (GET /api/v1/live), and the page showing that day
// reloads in place. One connection per tab, for as long as the app is open.
import { useEffect, useRef } from 'react'
import { V1 } from './api'

/** A day whose facts read differently now. An empty date: anything may have changed. */
export interface DayChange { date: string; sources: string[] }

const EVENT = 'pd:day'
let es: EventSource | null = null
let users = 0
let retry = 0
let seen = false

function tell(c: DayChange) { window.dispatchEvent(new CustomEvent<DayChange>(EVENT, { detail: c })) }

function open() {
  if (es || users === 0 || typeof EventSource === 'undefined') return
  es = new EventSource(`${V1}/live`)
  // back after a break (Day restarted, the laptop slept): something may have been missed
  es.addEventListener('hello', () => { if (seen) tell({ date: '', sources: [] }); seen = true })
  es.addEventListener('day', e => { try { tell(JSON.parse((e as MessageEvent).data)) } catch { /* not ours */ } })
  es.onerror = () => {
    // the browser tries again on its own after a dropped connection; after a refusal
    // (signed out, too many tabs) it gives up, so try again a little later
    if (es?.readyState === EventSource.CLOSED) {
      es = null
      window.clearTimeout(retry)
      retry = window.setTimeout(open, 60_000)
    }
  }
}

/** Opens the tab's connection; the returned function closes it. */
export function startLive(): () => void {
  users++
  open()
  return () => {
    users--
    if (users > 0) return
    window.clearTimeout(retry)
    es?.close()
    es = null
  }
}

/** Calls cb when one of the person's days changed. */
export function useDayChanged(cb: (c: DayChange) => void) {
  const ref = useRef(cb)
  ref.current = cb
  useEffect(() => {
    const h = (e: Event) => ref.current((e as CustomEvent<DayChange>).detail)
    window.addEventListener(EVENT, h)
    return () => window.removeEventListener(EVENT, h)
  }, [])
}
