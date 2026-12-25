/** Where techscore publishes its results. */
export const TECHSCORE = 'https://scores.collegesailing.org/'

/** A regatta's notice board there, by its techscore key ("f26/oberg"). */
export const techscoreNoticeBoard = (key: string) => `${TECHSCORE}${key}/notices/`
