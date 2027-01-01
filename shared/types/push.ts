/** A notification on someone's device, as the server sends it and public/hub-sw.js shows it. */
export interface PushNotice {
  title: string
  body: string
  /** The page it opens. */
  url: string
  /** A new one takes the place of the one with the same tag. */
  tag: string
  /** Chat: its text goes below that of the one it replaces. */
  stack?: boolean
  /** Which of those comes first: pushes can arrive in any order. */
  order: number
}
