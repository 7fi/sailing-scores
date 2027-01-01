import { describe, expect, it } from 'vitest'
import { asksNotToBeTracked, countedPage, isVisitorId, onlyWhatIsCounted } from './visits'

describe('countedPage', () => {
  it('keeps the address of a public page', () => {
    expect(countedPage('/:season()/:regatta()/full-scores', '/f26/danmark/full-scores')).toEqual({
      kind: '/:season/:regatta/full-scores',
      path: '/f26/danmark/full-scores',
    })
    expect(countedPage('/compare/:sailors(.*)*', '/compare/a/b')).toEqual({ kind: '/compare/:sailors', path: '/compare/a/b' })
    expect(countedPage('/rankings/:list?', '/rankings')).toEqual({ kind: '/rankings/:list', path: '/rankings' })
    expect(countedPage('/', '/')).toEqual({ kind: '/', path: '/' })
  })

  it("doesn't say which team or regatta a private page is about", () => {
    for (const [pattern, path] of [
      ['/hub', '/hub'],
      ['/hub/:team()', '/hub/yale'],
      ['/hub/:team()/chat/:channel()', '/hub/yale/chat/12'],
      ['/hub/:team()/events/:id()', '/hub/yale/events/7'],
      ['/:season()/:regatta()/manage', '/f26/danmark/manage'],
      ['/:season()/:regatta()/manage/rp', '/f26/danmark/manage/rp'],
      ['/teams/:team()/manage', '/teams/yale/manage'],
      ['/admin/users', '/admin/users'],
    ] as const) {
      const page = countedPage(pattern, path)
      expect(page.path).toBe(page.kind)
      expect(page.path).not.toMatch(/yale|danmark|\d/)
    }
  })
})

describe('onlyWhatIsCounted', () => {
  const site = new URL('https://scores.example.com/reset-password?token=secret')
  const page = { kind: '/hub/:team/chat/:channel', path: '/hub/:team/chat/:channel' }
  const before = { kind: '/teams/:team', path: '/teams/yale' }
  const sent = (event: string, properties: Record<string, unknown> = {}) => ({
    uuid: 'u',
    event,
    $set: { email: 'a@example.com' },
    $set_once: { $initial_current_url: 'https://scores.example.com/hub/yale?x=secret' },
    properties: {
      token: 'phc',
      distinct_id: 'd',
      $session_id: 's',
      $browser: 'Chrome',
      $current_url: 'https://scores.example.com/hub/yale/chat/12?x=secret',
      $pathname: '/hub/yale/chat/12',
      $prev_pageview_pathname: '/hub/yale/secret',
      $prev_pageview_duration: 3,
      $session_entry_url: 'https://scores.example.com/hub/yale?x=secret',
      title: 'Yale secret plans',
      $raw_user_agent: 'secret',
      $referrer: 'https://www.google.com/search?q=secret',
      $referring_domain: 'www.google.com',
      $process_person_profile: true,
      ...properties,
    },
  })

  it('sends only what is on the list, and never a private address, a title or a query', () => {
    const out = onlyWhatIsCounted(sent('$pageview'), site, page, before)
    expect(JSON.stringify(out)).not.toMatch(/secret|email|hub\/yale/)
    expect(out).toEqual({
      uuid: 'u',
      event: '$pageview',
      properties: {
        token: 'phc',
        distinct_id: 'd',
        $session_id: 's',
        $browser: 'Chrome',
        $current_url: 'https://scores.example.com/hub/:team/chat/:channel',
        $host: 'scores.example.com',
        $pathname: '/hub/:team/chat/:channel',
        page_kind: '/hub/:team/chat/:channel',
        $prev_pageview_pathname: '/teams/yale',
        $prev_pageview_duration: 3,
        $referrer: 'https://www.google.com/',
        $referring_domain: 'www.google.com',
        $process_person_profile: false,
      },
    })
  })

  it('puts the time spent on the page being left', () => {
    expect(onlyWhatIsCounted(sent('$pageleave'), site, page, before).properties.$prev_pageview_pathname).toBe(page.path)
  })

  it("doesn't count the site itself as where someone came from", () => {
    const { properties } = onlyWhatIsCounted(sent('$pageview', { $referring_domain: site.host }), site, page, null)
    expect(properties).toMatchObject({ $referrer: '$direct', $referring_domain: '$direct' })
    expect(properties).not.toHaveProperty('$prev_pageview_pathname')
  })
})

it('reads the cookie and the privacy settings of a browser', () => {
  expect(isVisitorId(crypto.randomUUID())).toBe(true)
  for (const value of ['off', '', undefined, 'me@example.com']) expect(isVisitorId(value)).toBe(false)
  expect(asksNotToBeTracked([undefined, '1'])).toBe(true)
  expect(asksNotToBeTracked([true])).toBe(true)
  expect(asksNotToBeTracked([undefined, null, '0', 'unspecified', false])).toBe(false)
})
