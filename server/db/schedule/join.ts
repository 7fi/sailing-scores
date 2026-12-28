/**
 * Making one of two rows for the same regatta. Everything with a foreign key to regattas(id) comes along by itself, so what's
 * built on regattas later doesn't have to be added here. Works inside the caller's transaction.
 */
import { list, type Batch, type Statement } from '../statements'

/** What the regatta that stays has of its own, or is put together again from the schedule. */
const NOT_MOVED = ['regatta_hosts', 'regatta_schedules', 'schedule_event_not']

const referencesTo = (table: string): Statement => [
  `SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = ? AND REFERENCED_COLUMN_NAME = 'id'`,
  [table],
]
type Reference = { t: string; c: string }

/**
 * Move what refers to `gone` over to `keep`, and delete it. Its address redirects from then on. Where both have the same
 * thing, `keep`'s stays; two events in a team's hub become one, with both's sailors and chat. The schedule has to be put
 * together again afterwards (refreshSchedules).
 */
export async function joinRegattas(db: Batch, keep: number, gone: number) {
  const [toRegattas, toEvents, both, addresses] = (await db.run([
    referencesTo('regattas'),
    referencesTo('hub_events'),
    [
      `SELECT a.id AS stays, b.id AS goes, (SELECT id FROM hub_channels WHERE event_id = a.id) AS channel, (SELECT id FROM hub_channels WHERE event_id = b.id) AS other
         FROM hub_events a JOIN hub_events b ON b.team_id = a.team_id AND b.regatta_id = ? WHERE a.regatta_id = ?`,
      [gone, keep],
    ],
    [
      `SELECT r.id, r.season_id, r.slug, r.source_key,
              (SELECT x.id FROM regattas x WHERE x.season_id = r.season_id AND x.slug = SUBSTRING_INDEX(r.source_key, '/', -1)) AS has_own
         FROM regattas r WHERE r.id IN (?)`,
      [[keep, gone]],
    ],
  ])) as [
    Reference[],
    Reference[],
    { stays: number; goes: number; channel: number | null; other: number | null }[],
    { id: number; season_id: number; slug: string; source_key: string | null; has_own: number | null }[],
  ]

  for (const { stays, goes, channel, other } of both) {
    db.later(
      [
        `UPDATE hub_events a JOIN hub_events b ON b.id = ?
            SET a.start_time = COALESCE(a.start_time, b.start_time), a.end_time = COALESCE(a.end_time, b.end_time),
                a.location = COALESCE(a.location, b.location), a.notes = COALESCE(a.notes, b.notes), a.everyone = a.everyone OR b.everyone,
                a.planning = a.planning AND b.planning,
                a.removed_at = IF(b.removed_at IS NULL, NULL, a.removed_at)
          WHERE a.id = ?`,
        [goes, stays],
      ],
      // Two lineups can't be made one: the staying event's is kept, unless nobody is in it.
      [`DELETE a FROM hub_lineups a JOIN hub_lineups b ON b.event_id = ? LEFT JOIN hub_lineup_seats s ON s.event_id = a.event_id WHERE a.event_id = ? AND s.event_id IS NULL`, [goes, stays]],
      ['DELETE b FROM hub_lineups b JOIN hub_lineups a ON a.event_id = ? WHERE b.event_id = ?', [stays, goes]],
      ...toEvents.filter((x) => x.t !== 'hub_channels').map((x) => move(x, goes, stays)),
    )
    if (other && channel) db.later(['UPDATE hub_messages SET channel_id = ? WHERE channel_id = ?', [channel, other]])
    else if (other) db.later(['UPDATE hub_channels SET event_id = ? WHERE id = ?', [stays, other]])
    db.later(['DELETE FROM hub_events WHERE id = ?', [goes]])
  }
  db.later(
    // Said to be different once, and now the same.
    ['DELETE n FROM schedule_event_not n JOIN schedule_events e ON e.id = n.event_id WHERE e.regatta_id = ? AND n.regatta_id = ?', [gone, keep]],
    ...toRegattas.filter((x) => !NOT_MOVED.includes(x.t)).map((x) => move(x, gone, keep)),
    rememberAddress(gone, keep),
    // Whatever couldn't move, because `keep` has its own, goes with it.
    ['DELETE FROM regattas WHERE id = ?', [gone]],
    ['UPDATE regattas SET hidden_at = NULL WHERE id = ?', [keep]],
  )
  // A regatta from techscore has a numbered address when the other had its own.
  const kept = addresses.find((r) => r.id === keep)
  const slug = kept?.source_key?.split('/')[1]
  if (kept && slug && slug !== kept.slug && (!kept.has_own || kept.has_own === gone)) {
    db.later(rememberAddress(keep, keep), ['UPDATE regattas SET slug = ? WHERE id = ?', [slug, keep]], forgetAddresses(list([keep])))
  }
}

const move = ({ t, c }: Reference, from: number, to: number): Statement => ['UPDATE IGNORE ?? SET ?? = ? WHERE ?? = ?', [t, c, to, c, from]]

/** Keep a regatta's address for a redirect to `to`, before it changes or the row goes. */
export const rememberAddress = (regattaId: number, to: number): Statement => [
  `INSERT INTO regatta_addresses (season_id, slug, regatta_id) SELECT season_id, slug, ? FROM regattas WHERE id = ?
   ON DUPLICATE KEY UPDATE regatta_id = VALUES(regatta_id)`,
  [to, regattaId],
]

/** Old addresses that are regattas' own again. */
export const forgetAddresses = (regattaIds: (number | null)[]): Statement => [
  'DELETE a FROM regatta_addresses a JOIN regattas r ON r.season_id = a.season_id AND r.slug = a.slug WHERE r.id IN (?)',
  [regattaIds],
]
