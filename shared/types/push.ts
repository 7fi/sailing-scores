/** A notification on someone's device, as the server sends it and public/hub-sw.js shows it. */
export interface PushNotice {
  title: string
  body: string
  /** The page it opens. */
  url: string
  /** Notifications with the same tag are put together in one. */
  tag: string
  /** Which of those comes first: pushes can arrive in any order. */
  order: number
}
