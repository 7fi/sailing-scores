/**
 * Techscore profiles known to be the same person, duplicate first, then the one to keep. Each is a techscore link, or
 * "Name-School" for a sailor techscore never linked. `npm run db:merge` merges the ones that are here.
 * Most merges are made at /admin/sailors instead and aren't listed.
 */
export const KNOWN_DUPLICATES: Record<string, string> = {
  'carter-anderson-2027': 'carter-anderson',
  'elliott-bates-2021': 'elliott-bates',
  'ian-hopkins-guerra-2026': 'ian-hopkins-guerra',
  'connor-nelson-2024': 'connor-nelson',
  'Gavin Hudson-Northeastern': 'gavin-hudson',
  'Jeremy Bullock-Northeastern': 'jeremy-bullock',
  'Emma Cole-Northeastern': 'emma-cole',
  'emma-cole-2026': 'emma-cole',
  'kaelyn-holmes-2029': 'kaelyn-holmes',
  'Nathalie Caudron-Northeastern': 'nathalie-caudron',
  'olivia-figley-2026': 'olivia-figley',
  'Winter vetrone-Northeastern': 'winter-vetrone',
  'pierce-olsen-2029': 'pierce-olsen',
  'fynn-olsen-2029': 'fynn-olsen',
  'marcus-abate-2020': 'marcus-abate',
  'jan-mistak-2029': 'jan-mistak',
}
