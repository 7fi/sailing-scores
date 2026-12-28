/**
 * Who may do what. Site admins may do everything. A regatta is scored by its scorers
 * (regatta_scorers) and the managers of its host teams; an entry's RP is edited by the
 * managers of the entry's team.
 */
import { query, queryOne } from '../../utils/db'
import type { ManagerRole, RegattaAccess, TeamRef } from '../../../shared/types/api'

export async function isSiteAdmin(userId: string): Promise<boolean> {
  return !!(await queryOne('SELECT 1 FROM site_admins WHERE user_id = ?', [userId]))
}

export function managedTeams(userId: string) {
  return query<TeamRef & { id: number; role: ManagerRole }>(
    `SELECT t.id, t.slug, t.school_name AS schoolName, m.role
       FROM team_managers m JOIN teams t ON t.id = m.team_id
      WHERE m.user_id = ?
      ORDER BY t.school_name`,
    [userId],
  )
}

export async function canManageTeam(userId: string, teamId: number): Promise<boolean> {
  const row = await queryOne<{ ok: 0 | 1 }>(
    `SELECT EXISTS(SELECT 1 FROM site_admins WHERE user_id = ?)
         OR EXISTS(SELECT 1 FROM team_managers WHERE user_id = ? AND team_id = ?) AS ok`,
    [userId, userId, teamId],
  )
  return !!row?.ok
}

export async function regattaAccess(userId: string, regattaId: number): Promise<RegattaAccess> {
  const [flags, rp] = await Promise.all([
    queryOne<{ admin: 0 | 1; scorer: 0 | 1; host: 0 | 1 }>(
      `SELECT EXISTS(SELECT 1 FROM site_admins WHERE user_id = ?) AS admin,
              EXISTS(SELECT 1 FROM regatta_scorers WHERE regatta_id = ? AND user_id = ?) AS scorer,
              EXISTS(SELECT 1 FROM regatta_hosts h JOIN team_managers m ON m.team_id = h.team_id
                      WHERE h.regatta_id = ? AND m.user_id = ?) AS host`,
      [userId, regattaId, userId, regattaId, userId],
    ),
    query<{ id: number }>(
      `SELECT e.id FROM entries e
        WHERE e.regatta_id = ?
          AND (EXISTS(SELECT 1 FROM site_admins WHERE user_id = ?)
               OR EXISTS(SELECT 1 FROM team_managers m WHERE m.team_id = e.team_id AND m.user_id = ?))
        ORDER BY e.id`,
      [regattaId, userId, userId],
    ),
  ])
  const admin = !!flags?.admin
  return { admin, score: admin || !!flags?.scorer || !!flags?.host, rpEntryIds: rp.map((r) => r.id) }
}

/**
 * Regattas a user scores: listed as a scorer, or hosted by a team they manage. Not ones copied from
 * techscore, which aren't scored here, nor ones a team hosts that so far are only on the season's schedule:
 * techscore gets most of those too. Takes [userId, userId].
 */
export const SCORES = `r.source_key IS NULL AND (EXISTS(SELECT 1 FROM regatta_scorers sc WHERE sc.regatta_id = r.id AND sc.user_id = ?)
   OR (EXISTS(SELECT 1 FROM regatta_hosts h JOIN team_managers m ON m.team_id = h.team_id
               WHERE h.regatta_id = r.id AND m.user_id = ?)
       AND NOT EXISTS(SELECT 1 FROM regatta_schedules rs WHERE rs.regatta_id = r.id AND rs.owned)))`
