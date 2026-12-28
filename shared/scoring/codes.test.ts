import { describe, expect, it } from 'vitest'
import { TEAM_PENALTY_TYPES, TEAM_RECORD_PENALTY_TYPES } from '../validation/constants'
import { codeText } from './codes'
import { TEAM_RACE_CODES } from './teamRace'
import { PENALTY_CODES, REDRESS_CODES } from './types'

describe('codeText', () => {
  it('knows every code the scores can have', () => {
    for (const code of [...PENALTY_CODES, ...REDRESS_CODES, ...TEAM_RACE_CODES, ...TEAM_PENALTY_TYPES, ...TEAM_RECORD_PENALTY_TYPES]) {
      expect(codeText(code), code).toMatch(new RegExp(`^${code}: \\S.*\\. \\S.*\\.$`))
    }
  })
  it('says nothing about others', () => {
    expect(codeText('XYZ')).toBeNull()
  })
})
