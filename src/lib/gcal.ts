/**
 * "Add to Google Calendar": a link that opens Google Calendar with the event already filled in.
 * Nothing to sign in to and no access to anyone's calendar: the person checks it and saves it themselves.
 */
const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

export function googleCalendarUrl(e: { title: string; starts_at: string; duration_min: number | null }, details: string): string {
  const start = Date.parse(e.starts_at)
  const end = start + (e.duration_min && e.duration_min > 0 ? e.duration_min : 60) * 60_000
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${stamp(start)}/${stamp(end)}`, details })
  return `https://calendar.google.com/calendar/render?${q}`
}
