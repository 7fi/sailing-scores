import { describe, expect, it } from 'vitest'
import { matchTeams } from './teamNames'

const team = (slug: string, schoolName: string, nickname = '') => ({ slug, schoolName, nickname })
const teams = [
  team('boston-college', 'Boston College', 'Eagles'),
  team('boston-university', 'Boston University', 'Terriers'),
  team('british-columbia', 'British Columbia', 'Thunderbirds'),
  team('connecticut-college', 'Connecticut College', 'Camels'),
  team('miami-university', 'Miami University', 'RedHawks'),
  team('miami', 'U. Miami', 'Hurricanes'),
  team('ohio', 'Ohio', 'Bobcats'),
  team('ohio-state', 'Ohio State', 'Buckeyes'),
  team('old-dominion', 'Old Dominion', 'Monarchs'),
  team('connecticut', 'U. Connecticut', 'Huskies'),
  team('rhode-island', 'Rhode Island', 'Rams'),
  team('south-carolina', 'U South Carolina', 'Gamecocks'),
  team('southern-cal', 'Southern Cal', 'Trojans'),
  team('st-mary', "St. Mary's", 'Seahawks'),
  team('vermont', 'Vermont', 'Catamounts'),
]
const found = (q: string) => matchTeams(teams, q).map((t) => t.slug)

describe('matchTeams', () => {
  it('knows abbreviations', () => {
    expect(found('URI')).toEqual(['rhode-island'])
    // Its initials count too, but someone's own name for a team comes first.
    expect(found('bc')).toEqual(['boston-college', 'british-columbia'])
    expect(found('UVM')).toEqual(['vermont'])
    expect(found('odu')).toEqual(['old-dominion'])
    expect(found('usc')).toEqual(['south-carolina', 'southern-cal'])
  })
  it('knows full names where the list has short ones', () => {
    expect(found('University of Vermont')).toEqual(['vermont'])
    expect(found('University of Miami')[0]).toBe('miami')
    expect(found('Ohio State University')).toEqual(['ohio-state'])
    expect(found('UConn')).toEqual(['connecticut'])
    expect(found("St Mary's College of Maryland")).toEqual(['st-mary'])
  })
  it('keeps "college" and "university" when they tell teams apart', () => {
    expect(found('Boston College')).toEqual(['boston-college'])
    expect(found('boston university sailing team')).toEqual(['boston-university'])
    expect(found('boston')).toEqual(['boston-college', 'boston-university'])
  })
  it('finds nicknames and the start of words, but not the middle', () => {
    expect(found('terriers')).toEqual(['boston-university'])
    expect(found('domin')).toEqual(['old-dominion'])
    expect(found('minion')).toEqual([])
  })
  it('puts an exact name first', () => {
    expect(found('ohio')).toEqual(['ohio', 'ohio-state'])
  })
})
