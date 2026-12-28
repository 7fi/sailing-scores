/**
 * What an email says, and how it's laid out. Everyone who writes an email gives plain text; this is the only
 * place that makes HTML, and it escapes everything, so names and notes people wrote can't add any of their own.
 */
export interface LetterItem {
  title: string
  url?: string
  lines?: string[]
}

export interface Letter {
  subject: string
  /** Paragraphs at the start. */
  intro: string[]
  sections?: { heading?: string; items: LetterItem[] }[]
  button?: { label: string; url: string }
  /** Paragraphs after that. */
  outro?: string[]
  /** Small print: why they got it, and links to stop it. */
  footer?: { text: string; links?: { label: string; url: string }[] }
}

/**
 * Text on one line. Names and titles are written by users: a line break in one could start a new header in the
 * subject, or a paragraph of its own in the text, and characters that turn the direction round could disguise a link.
 */
export function oneLine(text: string, max = 300): string {
  const line = text.replace(/[\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeHtml = (text: string) => oneLine(text, 1000).replace(/[&<>"']/g, (c) => ENTITIES[c]!)

/** Only our own links go in emails, but a wrong one should be dead rather than run something. */
const href = (url: string) => (/^https?:\/\//.test(url) ? escapeHtml(url) : '#')

export function letterText(letter: Letter): string {
  const parts = [
    ...letter.intro.map((p) => oneLine(p, 1000)),
    ...(letter.sections ?? []).map(({ heading, items }) =>
      [
        ...(heading ? [oneLine(heading)] : []),
        ...items.map((i) => [`- ${oneLine(i.title)}`, ...(i.lines ?? []).map((l) => `  ${oneLine(l)}`), ...(i.url ? [`  ${i.url}`] : [])].join('\n')),
      ].join('\n\n'),
    ),
    ...(letter.button ? [`${letter.button.label}: ${letter.button.url}`] : []),
    ...(letter.outro ?? []),
  ]
  const { footer } = letter
  if (footer) parts.push(['--', footer.text, ...(footer.links ?? []).map((l) => `${l.label}: ${l.url}`)].join('\n'))
  return `${parts.join('\n\n')}\n`
}

// Some mail programs drop <style>, so everything is inline, and the classes only lighten colors where the page is dark.
const DARK = '@media (prefers-color-scheme:dark){.soft{color:#a9b4c2!important}.link{color:#8ab8f0!important}.line{border-color:#3a424d!important}}'
const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const paragraph = (text: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:24px">${escapeHtml(text)}</p>`

function itemHtml({ title, url, lines = [] }: LetterItem): string {
  const name = url
    ? `<a class="link" href="${href(url)}" style="color:#2f62a0;font-weight:600;text-decoration:none">${escapeHtml(title)}</a>`
    : `<span style="font-weight:600">${escapeHtml(title)}</span>`
  const rest = lines.map((l) => `<div class="soft" style="font-size:14px;line-height:20px;color:#5b6675">${escapeHtml(l)}</div>`).join('')
  return `<div class="line" style="padding:10px 0;border-top:1px solid #d8dee6"><div style="font-size:16px;line-height:22px">${name}</div>${rest}</div>`
}

export function letterHtml(letter: Letter, siteName: string): string {
  const sections = (letter.sections ?? []).map(({ heading, items }) => {
    const h = heading ? `<h2 class="soft" style="margin:0 0 6px;font-size:14px;line-height:20px;color:#5b6675">${escapeHtml(heading)}</h2>` : ''
    return `<div style="margin:0 0 20px">${h}${items.map(itemHtml).join('')}</div>`
  })
  const button = letter.button
    ? `<p style="margin:0 0 20px"><a href="${href(letter.button.url)}" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#1d3c66;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none">${escapeHtml(letter.button.label)}</a></p>`
    : ''
  const links = (letter.footer?.links ?? []).map((l) => `<a class="soft" href="${href(l.url)}" style="color:#5b6675;text-decoration:underline">${escapeHtml(l.label)}</a>`)
  const footer = letter.footer
    ? `<div class="soft line" style="margin:24px 0 0;padding:12px 0 0;border-top:1px solid #d8dee6;font-size:13px;line-height:20px;color:#5b6675">${escapeHtml(letter.footer.text)}${links.length ? `<br>${links.join(' &middot; ')}` : ''}</div>`
    : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(letter.subject)}</title>
<style>${DARK}</style>
</head>
<body style="margin:0;padding:0">
<div style="max-width:560px;margin:0 auto;padding:20px 16px;${FONT}">
<p class="soft" style="margin:0 0 20px;font-size:14px;line-height:20px;font-weight:700;color:#5b6675">${escapeHtml(siteName)}</p>
${letter.intro.map(paragraph).join('\n')}
${sections.join('\n')}
${button}
${(letter.outro ?? []).map(paragraph).join('\n')}
${footer}
</div>
</body>
</html>
`
}

export const letterEmail = (letter: Letter, siteName: string) => ({
  subject: letter.subject,
  text: letterText(letter),
  html: letterHtml(letter, siteName),
})
