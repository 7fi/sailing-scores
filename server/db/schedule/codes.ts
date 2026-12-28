/**
 * The codes the schedule sheets use for schools ("UCSB", "KP"), from ICSA's own list and the spellings people type instead.
 * They aren't techscore's: Harvard is "H" here and "HAR" there. A code that isn't here is shown as written and listed in
 * /admin/schedule, so new ones get noticed.
 */
import type { Conference } from './event'

/** Team slug -> codes, the usual one first. */
const CODES: Record<Conference, Record<string, string>> = {
  MAISA: {
    'american': 'AU', 'army': 'AR ARMY', 'bucknell': 'BUC', 'buffalo': 'UB', 'catholic-america': 'CUA', 'christopher-newport': 'CNU',
    'colgate': 'CLG', 'columbia': 'COL', 'cornell': 'COR', 'delaware': 'DEL', 'drexel': 'DRX', 'fordham': 'FRD', 'gannon': 'GAN',
    'george-washington': 'GWU GW', 'georgetown': 'GTN', 'hamilton': 'HMT', 'hampton': 'HU', 'hobart-william-sm': 'HWS',
    'indiana-pennsylvan': 'IUP', 'kean': 'KNU', 'kings-point': 'KP USMMA', 'lehigh': 'LEH', 'loyola-college': 'LOY', 'maryland': 'MD UMD-MD',
    'maryland-baltimore': 'MBC UMBC', 'mercyhurst-university': 'MU MHR MRH', 'monmouth': 'MON', 'navy': 'NA NAVY USNA', 'ny-maritime': 'NYM NYC',
    'ocean-county': 'OCN', 'old-dominion': 'ODU', 'ottawa': 'OTW', 'penn-state': 'PSU', 'penn-state-behrend': 'PSB',
    'pennsylvania': 'UPN PENN', 'pittsburgh': 'PIT PITT', 'princeton': 'PRN', 'queen': 'QU', 'rensselaer': 'RPI', 'rochester': 'RIT',
    'rochester-maisa': 'ROC', 'royal-military': 'RMC', 'rutgers': 'RUT', 'salisbury': 'SSU', 'skidmore': 'SKD', 'st-john': 'SJC',
    'st-mary': 'SMC SMCM', 'stevens': 'STV', 'stony-brook': 'SBU', 'syracuse': 'SYR', 'toronto': 'TOR', 'villanova': 'VIL', 'virginia': 'UVA',
    'virginia-tech': 'VT', 'washington-college': 'WAC', 'webb-institute': 'WEB WEBB', 'william-and-mary': 'WM W&M',
  },
  MCSA: {
    'akron': 'AKR', 'baldwin-wallace-university': 'BWU', 'bowling-green': 'BGS BGSU', 'carleton': 'CAR', 'carthage-college': 'CARC',
    'case-western': 'CWR CWRU', 'chicago': 'CHI', 'cincinnati': 'UCIN', 'cleveland-state-university': 'CLSU', 'denison': 'DEN',
    'grand-valley-state': 'GVSU GVS', 'great-lakes': 'GLMA', 'grinnell': 'GRI', 'hillsdale-college': 'HILL', 'hope': 'HOP HOPE',
    'illinois': 'ILL', 'illinois-chicago': 'UIC', 'indiana': 'IU', 'iowa': 'IOWA', 'iowa-state': 'ISU', 'john-carroll': 'JCU', 'kenyon': 'KEN',
    'lake-forest': 'LFC', 'lawrence': 'LAW', 'marquette': 'MRQ', 'miami-university': 'MUO', 'michigan': 'MICH UM', 'michigan-state': 'MSU',
    'michigan-tech': 'MTU', 'minnesota': 'UMN', 'nebraska-lincoln': 'UNL', 'northern-michigan': 'NMU', 'northwestern': 'NWU', 'notre-dame': 'ND',
    'ohio': 'OU', 'ohio-state': 'OSU', 'purdue': 'PUR', 'robert-morris': 'RMUI', 'saginaw-valley': 'SVSU', 'saint-thomas': 'STT',
    'st-marys-college': 'STMC', 'st-olaf-college': 'SO', 'toledo': 'TOL', 'uw-milwaukee': 'UWM', 'washington': 'WUN WASHU',
    'western-michigan': 'WMU', 'wisconsin': 'WIS WISC', 'wittenberg': 'WU',
  },
  NEISA: {
    'amherst': 'A', 'babson': 'BAB', 'bates': 'BAT', 'bentley': 'BENT', 'boston-college': 'BC', 'boston-university': 'BU', 'bowdoin': 'BOW',
    'brandeis': 'BDS', 'brown': 'BR BROWN', 'coast-guard': 'CGA USCGA', 'colby': 'CBY', 'connecticut': 'UCONN', 'connecticut-college': 'CC CONN',
    'dalhousie': 'DAL', 'dartmouth': 'D DART', 'emmanuel-college': 'EMCO', 'endicott': 'EC', 'fairfield': 'FF', 'harvard': 'H HAR',
    'holy-cross': 'HC', 'johnson-and-wales': 'JW', 'landing-school': 'LAN', 'maine': 'UME', 'maine-maritime': 'MMA', 'mass-amherst': 'UMA UMASS',
    'mass-boston': 'UMAB', 'mass-maritime': 'MSM', 'mcgill': 'MCG', 'middlebury': 'MID', 'mit': 'MIT', 'mitchell': 'MCH', 'new-england': 'UNE',
    'new-hampshire': 'UNH', 'northeastern': 'NU', 'olin': 'OLIN', 'plymouth-state': 'PLYM', 'providence': 'PC', 'rhode-island': 'URI',
    'roger-williams': 'RWU RW', 'sacred-heart': 'SHU', 'salve-regina': 'SRU SR', 'southern-maine': 'USM', 'trinity': 'TRI', 'tufts': 'T TUF',
    'umass-dartmouth': 'UMD', 'vermont': 'V UVM', 'wellesley': 'WEL', 'wentworth-institute': 'WIT', 'wesleyan': 'WES', 'williams': 'WIL',
    'worcester-polytech': 'WPI', 'yale': 'Y YAL YALE',
  },
  // With NWICSA, whose teams the sheets count as PCCSC's.
  PCCSC: {
    'arizona-state': 'ASU', 'berkeley': 'CAL', 'british-columbia': 'UBC', 'cal-maritime': 'CMA', 'cal-poly': 'SLO CP', 'channel-islands': 'CSUCI',
    'chapman': 'CHAP', 'csu-long-beach': 'CSULB LBSU', 'gonzaga': 'GON ZAGS', 'hawaii': 'UH HI', 'lewis-clark': 'LEW', 'long-beach-city-coll': 'LBCC',
    'monterey-bay': 'CSUM CSUMB', 'oregon': 'OR UO', 'oregon-state': 'ORST', 'portland-state': 'PS', 'puget-sound': 'UPS', 'san-diego-state': 'SDSU',
    'santa-barbara-city': 'SBCC', 'santa-clara': 'SCU', 'southern-cal': 'USC', 'stanford': 'STAN', 'uc-davis': 'UCD', 'uc-irvine': 'UCI',
    'uc-los-angeles': 'UCLA', 'uc-san-diego': 'UCSD', 'uc-santa-barbara': 'UCSB', 'uc-santa-cruz': 'UCSC', 'univ-of-nevada-reno': 'UNR',
    'victoria': 'VIC UVIC', 'washington-nwicsa': 'UW', 'western-washington': 'WWU', 'westmont-college': 'WEST',
  },
  SAISA: {
    'alabama': 'BAMA', 'auburn': 'AUB', 'charleston': 'COC COFC', 'citadel': 'CIT', 'clemson': 'CLE', 'college-of-coastal-georgia': 'CCGA',
    'davidson': 'DAV', 'duke': 'DUK DUKE', 'east-carolina': 'ECU', 'eckerd': 'ECK', 'embry-riddle': 'ERAU EMB', 'emory': 'EMO', 'fiu': 'FIU',
    'flagler': 'FLG', 'florida': 'FLA', 'florida-atlantic': 'FAU', 'florida-gulf-coast': 'FGCU', 'florida-state': 'FSU', 'florida-tech': 'FIT',
    'georgia': 'GA UGA', 'georgia-southern-university': 'GSU', 'georgia-tech': 'GT', 'jacksonville': 'JU JAX', 'miami': 'MIA', 'new-college': 'NEW',
    'north-carolina': 'UNC', 'north-carolina-state': 'NCS NCST NCSU', 'north-florida': 'UNF', 'palm-beach-atlantic': 'PBAU PBA', 'rollins': 'ROL',
    'sewanee': 'SEW', 'south-carolina': 'SC', 'south-florida': 'USF', 'tennessee': 'UTN UTK', 'unc-wilmington': 'UNCW',
    'university-of-central-florida': 'UCF', 'ut-chattanooga': 'UTC', 'vanderbilt': 'VAN VANDY', 'wake-forest': 'WFU',
  },
  SEISA: {
    'baylor': 'BAY', 'central-oklahoma': 'UCO', 'colorado': 'UCB', 'kansas': 'KU', 'louisiana-tech': 'LTU', 'loyola': 'LU', 'lsu': 'LSU',
    'new-orleans': 'UNO', 'north-texas': 'UNT', 'oklahoma': 'UOK', 'oklahoma-city': 'OCU', 'oklahoma-state': 'OKS', 'ole-miss': 'MISS OLEMISS',
    'rice': 'RICE', 'south-alabama': 'USA', 'southern-methodist': 'SMU', 'texas': 'UT', 'texas-am': 'TAMU', 'texas-am-christ': 'TAMCC TAMUCC',
    'texas-am-galveston': 'TAMUG TAMG', 'texas-christian-university': 'TCU', 'texas-tech-university': 'TTU', 'tulane': 'TUL TU', 'west-florida': 'UWF',
  },
}

const TEAMS = new Map(
  Object.entries(CODES).flatMap(([conference, teams]) =>
    Object.entries(teams).flatMap(([slug, codes]) => codes.split(' ').map((code) => [code, { slug, conference: conference as Conference }] as const)),
  ),
)

/**
 * The team a code stands for, or null. `conference` is whose list it's in, or whose sheet: "USC" is South Carolina to SAISA
 * and Southern Cal to everyone else.
 */
export function teamOf(code: string, conference: Conference | null): { slug: string; conference: Conference } | null {
  const c = code.toUpperCase()
  return (c === 'USC' && conference === 'SAISA' ? TEAMS.get('SC') : TEAMS.get(c)) ?? null
}

export const codesOf = (slug: string): string[] => Object.values(CODES).flatMap((teams) => teams[slug]?.split(' ') ?? [])
