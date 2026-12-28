<script setup lang="ts">
import { FINISH_CODES, TEAM_ONLY_CODES, TEAM_PENALTIES } from '~~/shared/scoring/codes'
import { TEAM_RACE_CODES, type TeamRaceCode } from '~~/shared/scoring/teamRace'
import { isRedressCode, type FinishCode } from '~~/shared/scoring/types'
import { CONFERENCES } from '~~/shared/utils/conferences'
import { TEAM_RECORD_PENALTY_TYPES } from '~~/shared/validation/constants'

useSeoMeta({
  title: 'How scoring works',
  description: 'College sailing scores in plain words: A and B division, why the lowest score wins, codes such as DNF and OCS, ties, and team racing.',
})

const parts = [
  { id: 'regatta', title: 'How a regatta works' },
  { id: 'points', title: 'Points' },
  { id: 'pages', title: 'Reading the pages' },
  { id: 'codes', title: 'Codes' },
  { id: 'penalties', title: 'Team penalties' },
  { id: 'ties', title: 'Ties' },
  { id: 'team-racing', title: 'Team racing' },
  { id: 'conferences', title: 'Conferences' },
] as const
const title = Object.fromEntries(parts.map((p) => [p.id, p.title])) as Record<(typeof parts)[number]['id'], string>

const finishCodes = (Object.keys(FINISH_CODES) as FinishCode[]).map((code) => ({ id: code.toLowerCase(), code, meaning: FINISH_CODES[code] }))
const lastPlace = finishCodes.filter((c) => !isRedressCode(c.code))
const averaged = finishCodes.filter((c) => isRedressCode(c.code))

const penalties = TEAM_RECORD_PENALTY_TYPES.map((code) => ({ id: code.toLowerCase(), code, meaning: TEAM_PENALTIES[code] }))

/** README, "Team racing rules implemented". */
const TEAM_CODE_SCORES: Record<TeamRaceCode, string> = {
  DNS: '6',
  DNF: '6',
  RET: '6',
  OCS: 'Its place + 10',
  NSC: 'Its place + 6',
  DSQ: 'Its place + 6',
  PEN: 'Its place + the points given',
  BKD: 'What the judges give it',
  RDG: 'What the judges give it',
}
const teamCodes = TEAM_RACE_CODES.map((code) => ({
  id: `team-${code.toLowerCase()}`,
  code,
  meaning: code in TEAM_ONLY_CODES ? TEAM_ONLY_CODES[code as keyof typeof TEAM_ONLY_CODES] : FINISH_CODES[code as FinishCode],
  score: TEAM_CODE_SCORES[code],
}))

/** Every way for three boats to take less than half of the 21 points that six places add up to. */
const winning: string[] = []
for (let a = 1; a <= 6; a++) for (let b = a + 1; b <= 6; b++) for (let c = b + 1; c <= 6; c++) if (a + b + c < 10.5) winning.push(`${a}-${b}-${c}`)
</script>

<template>
  <article class="max-w-2xl space-y-4 text-sm leading-6 text-slate-700">
    <header>
      <h1 class="text-xl font-bold tracking-tight text-slate-900">How scoring works</h1>
      <p class="mt-1">College sailing in plain words, for anyone new to it.</p>
      <nav class="mt-1 flex flex-wrap gap-x-3 text-[13px]" aria-label="On this page">
        <a v-for="p in parts" :key="p.id" :href="`#${p.id}`">{{ p.title }}</a>
      </nav>
    </header>

    <ScoringSection id="regatta" :title="title.regatta">
      <p>
        A regatta usually takes a weekend. One school hosts it and provides the boats, which are all alike, and the teams sail many short
        races. Each boat goes around a course marked by buoys, and the first across the finish line wins the race.
      </p>
      <ul class="mt-2 list-disc space-y-1 pl-5">
        <ScoringTerm id="skipper" name="Skipper and crew">
          Most boats have two people in them. The skipper steers, and the crew trims the front sail and helps keep the boat flat.
        </ScoringTerm>
        <ScoringTerm id="divisions" name="A and B division">
          A team splits its sailors into two boats, A and B. The A boats of all the teams race each other, then the B boats do, taking turns
          all weekend. Both count the same, so B isn't a second team: a school wins with a good A <em>and</em> a good B. Some regattas have
          three or four divisions, or only one.
        </ScoringTerm>
        <ScoringTerm id="combined" name="Combined division">
          The divisions race all together instead of taking turns. Each team then has two or more boats in every race.
        </ScoringTerm>
        <ScoringTerm id="singlehanded" name="Singlehanded">One person to a boat. Everyone sails for themselves, and a school can have several there.</ScoringTerm>
        <ScoringTerm id="fleet-racing" name="Fleet racing">
          Every team is in the race at once. It's what most regattas are. The other kind is <a href="#team-racing">team racing</a>, two
          teams at a time.
        </ScoringTerm>
        <ScoringTerm id="rotation" name="Rotation">
          No two boats are quite as fast, so the teams trade boats every few races. The rotation is the list of which boat each team has in
          each race. Boats are told apart by the number on the sail, so it's also how to find someone on the water.
        </ScoringTerm>
        <ScoringTerm id="rp" name="RP">
          The record of participation: who sailed in which races. Teams can change who is in a boat between races. Many send their RP in at
          the end of the regatta, so names can be missing until then.
        </ScoringTerm>
      </ul>
    </ScoringSection>

    <ScoringSection id="points" :title="title.points">
      <ul class="list-disc space-y-1 pl-5">
        <ScoringTerm id="low-score" name="The lowest score wins">
          A boat scores the place it finishes in: 1 point for first, 2 for second, 12 for twelfth. A team's points from every race in every
          division are added up, and the team with the fewest wins.
        </ScoringTerm>
        <ScoringTerm id="drops" name="No drops">
          Many sailing events let a boat leave out its worst race. College sailing doesn't. Every race counts, so doing well all weekend beats
          winning a few races.
        </ScoringTerm>
        <ScoringTerm id="not-counted" name="Races that don't count yet">
          While a regatta is being sailed, A division can be a few races ahead of B. Only races that every division has sailed count, to be
          fair to everyone. The others are grey in the full scores until the other division catches up. If it never does, they don't count.
        </ScoringTerm>
      </ul>
    </ScoringSection>

    <ScoringSection id="pages" :title="title.pages">
      <ul class="list-disc space-y-1 pl-5">
        <ScoringTerm id="standings" name="Standings">
          The teams in order, with the points each division has and the total. A blue <span class="text-navy-500">*</span> by a name means that
          a tie was broken, and a red <span class="text-red-700">*</span> by a score that it has penalty points in it. Point at either, or
          tap it, to see why.
        </ScoringTerm>
        <ScoringTerm id="full-scores" name="Full scores">
          Every race, with a line for each of a team's divisions and a column for each race. Small red letters are <a href="#codes">codes</a>.
          Point at a score, or tap it, to see who was in the boat.
        </ScoringTerm>
        <ScoringTerm id="sailors" name="Sailors">The RP. Numbers after a name are the races they sailed, if it wasn't all of them.</ScoringTerm>
        <ScoringTerm id="places" name="Places such as 3/18">Third out of 18.</ScoringTerm>
        <ScoringTerm id="live" name="While it's being sailed">
          A regatta's pages update by themselves every minute. The time at the top is when the scores last changed. Coming back, you see
          what's new since you last looked and how many places each team has moved. Teams with sailors you follow are highlighted.
        </ScoringTerm>
        <ScoringTerm id="rankings" name="Rankings">
          An estimate of who is strongest now, worked out from every race. They aren't part of any regatta's score.
          <NuxtLink to="/rankings/about">How the rankings work</NuxtLink>
        </ScoringTerm>
      </ul>
    </ScoringSection>

    <ScoringSection id="codes" :title="title.codes">
      <p>
        Letters with a score say that something happened to the boat in that race. Most cost it one point more than there are boats in the
        race: with 18 boats, 19 points. The boats that finished behind it move up a place. Judges can decide on other points.
      </p>
      <CodeTable :codes="lastPlace" class="mt-2" />
      <p class="mt-3">
        With these three, the boat scores the average of its own other races in the division, or the points the judges give it. If it
        finished better than that, it keeps its finish. The other boats' scores don't change, so two can have the same.
      </p>
      <CodeTable :codes="averaged" class="mt-2" />
    </ScoringSection>

    <ScoringSection id="penalties" :title="title.penalties">
      <p>
        These are for the team and not for one boat in one race. In fleet racing, each adds 20 points to one of the team's divisions unless
        the judges say otherwise. In team racing it takes wins off the team's record and adds losses, usually two of each.
      </p>
      <CodeTable :codes="penalties" class="mt-2" />
    </ScoringSection>

    <ScoringSection id="ties" :title="title.ties">
      <p>Teams with the same points are put in order by the first of these that separates them:</p>
      <ol class="mt-1 list-decimal space-y-1 pl-5">
        <li>Head to head. Go through every race, and see who scored better than the others in the tie more often.</li>
        <li>Best scores. List each team's scores from best to worst. The first difference decides, so more wins go first, then more seconds, and so on.</li>
        <li>The last race that all of them have a score in.</li>
      </ol>
      <p class="mt-2">
        If they're still level, the tie stands and they share the place. After three teams tied for 3rd, the next one is 6th. Ties for a place
        in a division are broken the same way.
      </p>
    </ScoringSection>

    <ScoringSection id="team-racing" :title="title['team-racing']">
      <p>
        Two teams race each other with three boats each, and it only matters how the three do together. That's why a boat that's ahead
        sometimes slows down: it's holding up an opponent to let a teammate past.
      </p>
      <ul class="mt-2 list-disc space-y-1 pl-5">
        <ScoringTerm id="combinations" name="Who wins a race">
          Each boat scores its place, and the team with the lower total wins. The six places add up to 21, so 10 or less wins and 11 or
          more loses. These win:
          <template v-for="(w, i) in winning" :key="w">{{ i ? ', ' : '' }}<span class="whitespace-nowrap">{{ w }}</span></template>. If a penalty makes the totals equal, the team that <em>doesn't</em> have the first
          place wins.
        </ScoringTerm>
        <ScoringTerm id="record" name="Record">
          7–2 is seven races won and two lost. Teams are placed by races won, or by the share of their races they won if some have sailed
          more than others.
        </ScoringTerm>
        <ScoringTerm id="round-robin" name="Round robin">
          A round in which every team races every other once. Later rounds can be for smaller groups, such as the top four.
        </ScoringTerm>
        <ScoringTerm id="sail-off" name="Sail-off">Extra races between tied teams. They decide the tie and aren't in the record.</ScoringTerm>
        <ScoringTerm id="team-ties" name="Ties">
          For 1st to 3rd place, or a place that qualifies for another regatta, it goes by the races between the tied teams, then a sail-off,
          then the points in the races between them. For other places there's no sail-off, and if they're still level they share the place.
          If teams tied for a top place haven't all raced each other, there's a sail-off, then the points against teams that all of them raced.
        </ScoringTerm>
        <ScoringTerm id="team-codes" name="Codes in team racing">Some score differently than in fleet racing:</ScoringTerm>
      </ul>
      <CodeTable :codes="teamCodes" score class="mt-2" />
      <p class="mt-2">When a boat gets 6 points for not finishing, the boats behind it move up a place.</p>
    </ScoringSection>

    <ScoringSection id="conferences" :title="title.conferences">
      <p>
        College sailing in the United States and Canada is split into seven conferences by region. Teams race mostly within theirs, and
        qualify through it for the national championships. An intersectional is a regatta for teams from several conferences.
      </p>
      <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <template v-for="[short, name] in CONFERENCES" :key="short">
          <dt class="font-semibold text-slate-900">{{ short }}</dt>
          <dd>{{ name }}</dd>
        </template>
      </dl>
    </ScoringSection>
  </article>
</template>
