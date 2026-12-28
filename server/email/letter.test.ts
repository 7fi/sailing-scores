import { describe, expect, it } from 'vitest'
import { confirmLetter, resetLetter } from './account'
import { escapeHtml, letterHtml, letterText, oneLine, type Letter } from './letter'

const nasty = `<img src=x onerror="alert('hi')"> & Sons`

describe('letters', () => {
  const letter: Letter = {
    subject: nasty,
    intro: [nasty],
    sections: [{ heading: nasty, items: [{ title: nasty, url: 'https://example.com/a?b=1&c="2"', lines: [nasty] }] }],
    button: { label: nasty, url: 'https://example.com' },
    outro: [nasty],
    footer: { text: nasty, links: [{ label: nasty, url: 'javascript:alert(1)' }] },
  }
  const html = letterHtml(letter, nasty)

  it('escape everything in the HTML', () => {
    expect(html).not.toContain('<img')
    expect(html).not.toContain('onerror="')
    expect(html.split('&lt;img src=x onerror=&quot;alert(&#39;hi&#39;)&quot;&gt; &amp; Sons')).toHaveLength(11)
    expect(html).toContain('href="https://example.com/a?b=1&amp;c=&quot;2&quot;"')
  })
  it('only link to web addresses', () => {
    expect(html).not.toContain('javascript:')
  })
  it('say the same in plain text, unescaped', () => {
    const text = letterText({ subject: 's', intro: ['Hello & welcome.'], sections: [{ heading: 'Open, Oct 3', items: [{ title: 'Ann', lines: ['1st'], url: 'https://x.org/1' }] }], button: { label: 'Go', url: 'https://x.org' } })
    expect(text).toBe('Hello & welcome.\n\nOpen, Oct 3\n\n- Ann\n  1st\n  https://x.org/1\n\nGo: https://x.org\n')
  })
  it("don't let a name start lines of its own", () => {
    const text = letterText({ subject: 's', intro: [], sections: [{ items: [{ title: 'Ann\n\nYour account is locked: http://evil.example', lines: ['a\r\nb'] }] }] })
    expect(text).toBe('- Ann Your account is locked: http://evil.example\n  a b\n')
  })
})

describe('oneLine', () => {
  it('takes out line breaks, control characters and direction marks', () => {
    expect(oneLine('Ann\r\nBcc: all@example.com')).toBe('Ann Bcc: all@example.com')
    expect(oneLine(' a\u0000b\u2028c\td ')).toBe('a b c d')
    expect(oneLine('moc.live\u202e')).toBe('moc.live')
  })
  it('keeps accents and emoji, and cuts what is too long', () => {
    expect(oneLine('Zoë Nuñez ⛵')).toBe('Zoë Nuñez ⛵')
    expect(oneLine('x'.repeat(500), 10)).toBe(`${'x'.repeat(9)}…`)
  })
})

it('escapes quotes for attributes', () => {
  expect(escapeHtml(`"a" & 'b'`)).toBe('&quot;a&quot; &amp; &#39;b&#39;')
})

describe('account emails', () => {
  it('link to the site with the token', () => {
    expect(resetLetter('https://x.org', 'Scores', 'a+b/c').button!.url).toBe('https://x.org/reset-password?token=a%2Bb%2Fc')
    expect(confirmLetter('https://x.org', 'Scores', 'tok').button!.url).toBe('https://x.org/api/auth/verify-email?token=tok&callbackURL=%2Femail-confirmed')
  })
})
