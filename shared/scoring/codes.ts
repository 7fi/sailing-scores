/**
 * What the codes in the scores mean, in plain words: on the page that explains scoring (/scoring) and wherever a
 * code can be opened. The types make sure that a new code gets an entry.
 */
import type { TEAM_RECORD_PENALTY_TYPES } from '../validation/constants'
import type { TeamRaceCode } from './teamRace'
import type { FinishCode } from './types'

export interface CodeMeaning {
  stands: string
  text: string
}

/** Scored as last place plus one, in fleet racing. */
const NON_FINISHES: Record<Exclude<FinishCode, 'BKD' | 'RDG' | 'BYE'>, CodeMeaning> = {
  DNC: { stands: 'Did not compete', text: "Wasn't at the start, or has no finish on record." },
  DNS: { stands: 'Did not start', text: 'Was there, but never started the race.' },
  DNF: { stands: 'Did not finish', text: "Started, but didn't finish." },
  RET: { stands: 'Retired', text: 'Dropped out, because of trouble or to own up to breaking a rule.' },
  RAF: { stands: 'Retired after finishing', text: 'Finished, then gave up the place for having broken a rule.' },
  OCS: { stands: 'On course side', text: "Over the starting line early, and didn't go back to start again." },
  BFD: { stands: 'Black flag disqualification', text: "Over the line in the last minute before a black flag start. Going back doesn't help." },
  UFD: { stands: 'U flag disqualification', text: "Over the line in the last minute before a U flag start. Going back doesn't help." },
  DSQ: { stands: 'Disqualified', text: 'Broke a rule, usually decided at a protest hearing.' },
  DNE: { stands: 'Disqualification not excludable', text: "Disqualified for something serious. The name means that it can't be dropped, but no race can in college sailing." },
}

/** Scored as the average of the boat's other races, unless it was given points. */
const AVERAGED: Record<'BKD' | 'RDG' | 'BYE', CodeMeaning> = {
  BKD: { stands: 'Breakdown', text: "Something on the boat broke, and it wasn't the sailors' doing." },
  RDG: { stands: 'Redress', text: "Made up for something that hurt the boat's score through no fault of its own." },
  BYE: { stands: 'Bye', text: 'Sat this race out as planned, such as when there are more teams than boats.' },
}

export const FINISH_CODES: Record<FinishCode, CodeMeaning> = { ...NON_FINISHES, ...AVERAGED }

/** Codes that only team racing has, or that count differently there. */
export const TEAM_ONLY_CODES: Record<Exclude<TeamRaceCode, FinishCode>, CodeMeaning> = {
  NSC: { stands: 'Did not sail the course', text: 'Missed a mark, or rounded one the wrong way.' },
  PEN: { stands: 'Penalty', text: 'Points added to a boat or to its team.' },
}

/** Penalties given to a team rather than to a boat in one race. */
export const TEAM_PENALTIES: Record<(typeof TEAM_RECORD_PENALTY_TYPES)[number], CodeMeaning> = {
  MRP: { stands: 'Missing RP', text: "The team didn't say in time who sailed which race." },
  PFD: { stands: 'Life jacket', text: 'Sailing without an approved life jacket, or with it undone.' },
  LOP: { stands: 'Missing pinnie', text: "Sailing without the numbered or colored vest that shows whose boat it is." },
  GDQ: { stands: 'General disqualification', text: 'Broke a rule of the regatta away from any one race.' },
  Discretionary: { stands: 'Discretionary', text: 'Wins the protest committee took off for breaking a rule.' },
  OTHER: { stands: 'Other', text: "Something else, which the scorer's comment should say." },
}

const ALL: Record<string, CodeMeaning> = { ...TEAM_PENALTIES, ...TEAM_ONLY_CODES, ...FINISH_CODES }

/** "OCS: On course side. Over the starting line early…" for a hint, or null for a code we don't know. */
export function codeText(code: string): string | null {
  const meaning = ALL[code]
  return meaning ? `${code}: ${meaning.stands}. ${meaning.text}` : null
}
