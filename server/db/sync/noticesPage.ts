/**
 * Read a techscore notice board (/{season}/{regatta}/notices/): the documents a host has posted, each
 * with a link and maybe a description and the races it's about. A regatta without any has no board.
 */
import { parse, type HTMLElement } from 'node-html-parser'
import { techscoreNoticeBoard } from '../../../shared/utils/techscore'

export interface Notice {
  title: string
  url: string
  races: string | null
  description: string | null
}

const text = (el: HTMLElement | null | undefined) => (el?.text ?? '').replace(/\s+/g, ' ').trim()

/** `key` is the regatta's ("f26/oberg"): the board's links are relative to it. */
export function parseNoticesPage(html: string, key: string): Notice[] {
  const notices: Notice[] = []
  for (const item of parse(html).querySelectorAll('.notice-item')) {
    const link = item.querySelector('.notice-title a')
    const href = link?.getAttribute('href')
    const board = techscoreNoticeBoard(key)
    if (!href || !URL.canParse(href, board)) continue
    const url = new URL(href, board)
    // It ends up in a link, so nothing but web addresses.
    if (!/^https?:$/.test(url.protocol) || url.href.length > 1024) continue
    notices.push({
      title: text(link).slice(0, 255) || url.pathname.split('/').pop()!,
      url: url.href,
      races: item.querySelectorAll('.notice-races-list li').map(text).filter(Boolean).join(', ').slice(0, 255) || null,
      description: item.querySelectorAll('.notice-description p').map(text).filter(Boolean).join('\n').slice(0, 5000) || null,
    })
  }
  return notices
}
