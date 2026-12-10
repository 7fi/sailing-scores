/**
 * Burgees from techscore. Each school's burgee is at
 * https://scores.collegesailing.org/inc/img/schools/{CODE}.png (180×120), with a 60×40
 * `{CODE}-40.png` beside it. Codes are case-sensitive. The cached full-scores pages show each
 * team's burgee, so the import reads codes from there first; this list covers teams whose pages
 * don't.
 */

const BASE = 'https://scores.collegesailing.org/inc/img/schools/'

/** "…/inc/img/schools/MIT-40.png" -> "MIT". */
export function burgeeCode(src: string): string | null {
  return /\/inc\/img\/schools\/([A-Za-z0-9_]+)(?:-(?:40|sq))?\.png$/.exec(src)?.[1] ?? null
}

/** techscore school name -> school code. */
export const SCHOOL_CODES: Record<string, string> = {
  'Boston College': 'BC', 'Harvard': 'HAR', 'Brown': 'BR', "St. Mary's": 'SMC', 'Georgetown': 'GTN', 'Yale': 'YAL',
  'Navy': 'NA', 'Vermont': 'UVM', 'Charleston': 'COC', 'Tufts': 'TUF', 'Hobart & William': 'HWS', 'Salve Regina': 'SR',
  'Roger Williams': 'RW', 'Old Dominion': 'ODU', 'South Florida': 'USF', 'Kings Point': 'KP', 'NY Maritime': 'NYM',
  'Stanford': 'STAN', 'Eckerd': 'ECK', 'Connecticut College': 'CC', 'Southern Cal': 'USC', 'Wisconsin': 'WIS',
  'Texas A&M Galveston': 'TAMUG', 'Washington': 'UW', 'Michigan': 'MICH', 'Texas': 'UT', 'American': 'AU',
  'Monmouth': 'MON', 'Delaware': 'DEL', 'Drexel': 'DRX', 'Webb Institute': 'WEB', 'Ocean County': 'OCN',
  'Rochester': 'RIT', 'U. Miami': 'MIA', 'UC Irvine': 'UCI', 'Tulane': 'TUL', 'Minnesota': 'UMN', 'Notre Dame': 'ND',
  'Saint Thomas': 'STT', 'Washington College': 'WAC', 'Hawaii': 'UH', 'Florida': 'FLA', 'Oregon': 'OR',
  'Northwestern': 'NWU', 'Texas A&M': 'TAMU', 'Coast Guard': 'CGA', 'Boston University': 'BU', 'MIT': 'MIT',
  'Bowdoin': 'BOW', 'Brandeis': 'BDS', 'Bates': 'BAT', 'Cornell': 'COR', 'Pennsylvania': 'UPN',
  'George Washington': 'GWU', 'Dartmouth': 'DART', 'Rhode Island': 'URI', 'UC Santa Barbara': 'UCSB',
  'UC Los Angeles': 'UCLA', 'Berkeley': 'CAL', 'Monterey Bay': 'CSUM', 'Fordham': 'FRD', 'Princeton': 'PRN',
  'Illinois': 'ILL', 'Chicago': 'CHI', 'Marquette': 'MRQ', 'Iowa': 'IOWA', 'Michigan State': 'MSU',
  'Northeastern': 'NU', 'Mass Maritime': 'MSM', 'McGill': 'MCG', 'Amherst': 'AMH', 'New Hampshire': 'UNH',
  'Western Washington': 'WWU', 'Portland State': 'PS', 'Puget Sound': 'UPS', 'Santa Clara': 'SCU',
  'UC San Diego': 'UCSD', 'UC Davis': 'UCD', 'Cal Poly': 'SLO', 'U. Connecticut': 'UCONN', 'UC Santa Cruz': 'UCSC',
  'Oregon State': 'ORST', 'Victoria': 'VIC', 'Virginia': 'UVA', 'Colgate': 'CLG', 'Columbia': 'COL', 'Hampton': 'HU',
  'Loyola College': 'LOY', 'U. Rochester': 'ROC', 'Western Michigan': 'WMU', 'Ohio State': 'OSU', 'Denison': 'DEN',
  'Clemson': 'CLE', 'Rollins': 'ROL', 'Tennessee': 'UTN', 'UNC Wilmington': 'UNCW', 'Jacksonville': 'JAX',
  'North Texas': 'UNT', 'Miami University': 'MUO', 'Ohio': 'OU', 'John Carroll': 'JCU', 'Penn State': 'PSU',
  'Michigan Tech': 'MTU', 'Northern Michigan': 'NMU', 'Hamilton': 'HMT', 'Army': 'AR', 'Wesleyan': 'WES',
  'Maine Maritime': 'MMA', 'Middlebury': 'MID', 'Williams': 'WIL', 'Cal Poly Maritime': 'CMA', 'Stevens': 'STV',
  'Rutgers': 'RUT', 'Purdue': 'PUR', "Queen's": 'QU', 'Buffalo': 'UB', 'Christopher Newport': 'CNU', 'Maryland': 'MD',
  'Vanderbilt': 'VAN', 'North Carolina': 'UNC', 'Georgia Tech': 'GT', 'Auburn': 'AUB', 'Duke': 'DUK',
  'Davidson': 'DAV', 'Florida Tech': 'FIT', 'North Carolina State': 'NCS', 'Embry-Riddle': 'EMB',
  'William and Mary': 'WM', 'Citadel': 'CIT', 'Virginia Tech': 'VT', 'Channel Islands': 'CSUCI', "St. John's": 'SJC',
  'British Columbia': 'UBC', 'Villanova': 'VIL', 'Maryland/Baltimore': 'MBC', 'Syracuse': 'SYR', 'Georgia': 'GA',
  'Dalhousie': 'DAL', 'Worcester Polytech': 'WPI', 'Loyola': 'LU', 'Bentley': 'BENT', 'Hope': 'HOP', 'Oklahoma': 'UOK',
  'Baylor': 'BAY', 'Toledo': 'TOL', 'Colby': 'CBY', 'Florida State': 'FSU', 'South Alabama': 'USA', 'Rice': 'RICE',
  'Kansas': 'KU', 'Arizona State': 'ASU', 'Lake Forest': 'LFC', 'Indiana': 'IU', 'U Toronto': 'TOR',
  'Washington U': 'WUN', 'Sacred Heart': 'SH', 'Central Oklahoma': 'UCO', 'UMass Dartmouth': 'UMD',
  'Stony Brook': 'SBU', 'Fairfield': 'FAR', 'Santa Barbara City': 'SBC', 'Indiana U Pennsylvan': 'IUP',
  'Grand Valley State': 'GVS', 'Catholic U America': 'CUOA', 'U South Carolina': 'SC', 'U Pittsburgh': 'PITT',
  'Wentworth Institute': 'WIT', 'Iowa State': 'ISU', 'Texas A&M C. Christ': 'TAMCC', 'Penn State Behrend': 'PSB',
  'U. Mass/ Amherst': 'UMASS', 'Hillsdale': 'HILL', 'San Diego State': 'SDSU', 'U Nebraska': 'UNL', 'U Maine': 'ume',
  'Mercyhurst': 'MU', 'Olin': 'OLIN', "Saint Mary's College": 'stmc', 'Palm Beach Atlantic': 'PBAU',
  'U of Central Florida': 'UCF', 'Texas Christian': 'TCU', 'Wake Forest': 'WFU', 'Saginaw Valley': 'SVSU',
  'Cleveland State': 'CLSU', 'Coastal Georgia': 'ccga', 'Sewanee': 'SEW', 'Case Western': 'CWR', 'Gonzaga': 'ZAGS',
  'Ole Miss': 'MISS', 'Florida Int': 'fiu', 'Louisiana Tech': 'LTU', 'Babson': 'BAB', 'Alabama': 'BAMA',
  'Lehigh': 'LEH',
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

async function download(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'sailing-scores-import' } })
    if (!res.ok) return null
    const body = Buffer.from(await res.arrayBuffer())
    return body.subarray(0, 8).equals(PNG) ? body : null
  } catch {
    return null
  }
}

/**
 * Downloads each code's burgee: the full size, else the 60×40 one. Codes with neither are left
 * out, so those teams keep the placeholder.
 */
export async function fetchBurgees(codes: string[], concurrency = 8): Promise<Map<string, Buffer>> {
  const out = new Map<string, Buffer>()
  const queue = [...new Set(codes)]
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let code = queue.shift(); code; code = queue.shift()) {
        const image = (await download(`${BASE}${code}.png`)) ?? (await download(`${BASE}${code}-40.png`))
        if (image) out.set(code, image)
      }
    }),
  )
  return out
}
