import { describe, expect, it } from 'vitest'
import { googleErrorText } from './oauth'

describe('googleErrorText', () => {
  it('explains an expired sign-in window', () => {
    expect(googleErrorText('bad_oauth_state', 'OAuth state has expired')).toMatch(/dar kartą/)
  })
  it('says when the person cancelled', () => {
    expect(googleErrorText('access_denied', null)).toMatch(/atšauktas/)
  })
  it('passes other reasons through', () => {
    expect(googleErrorText('server_error', 'Boom')).toBe('Nepavyko prisijungti su Google: Boom')
  })
})
