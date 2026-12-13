import { describe, expect, it } from 'vitest'
import { googleCalendarUrl } from './gcal'

describe('googleCalendarUrl', () => {
  it('fills in title, UTC start/end and details', () => {
    const url = new URL(googleCalendarUrl({ title: 'Luko rungtynės', starts_at: '2026-12-15T16:30:00.000Z', duration_min: 90 }, 'Lukas · Homeloop'))
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render')
    expect(url.searchParams.get('action')).toBe('TEMPLATE')
    expect(url.searchParams.get('text')).toBe('Luko rungtynės')
    expect(url.searchParams.get('dates')).toBe('20261215T163000Z/20261215T180000Z')
    expect(url.searchParams.get('details')).toBe('Lukas · Homeloop')
  })

  it('uses an hour when the length is not set', () => {
    const url = new URL(googleCalendarUrl({ title: 'Vakarienė', starts_at: '2026-12-15T17:00:00.000Z', duration_min: 0 }, ''))
    expect(url.searchParams.get('dates')).toBe('20261215T170000Z/20261215T180000Z')
  })
})
