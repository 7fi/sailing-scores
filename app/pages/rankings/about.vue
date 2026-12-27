<script setup lang="ts">
useSeoMeta({ title: 'How the rankings work' })

/** From the tables in ratings/README.md, which are made by `python -m ratings.backtest`. Update both together. */
const accuracy = [
  { kind: 'Fleet racing, all', regattas: 273, right: '71%' },
  { kind: 'National championships', regattas: 10, right: '64%' },
  { kind: 'National semifinals', regattas: 20, right: '71%' },
  { kind: 'Conference championships', regattas: 114, right: '76%' },
  { kind: 'Interconference regattas', regattas: 129, right: '69%' },
  { kind: 'Team racing, all', regattas: 284, right: '73%' },
]
</script>

<template>
  <div>
    <RankingsHeader />
    <article class="max-w-2xl space-y-4 text-sm leading-6 text-slate-700">
      <p>
        The rankings say who is <strong>strongest right now</strong>, from every college regatta of the last 4½ years. They aren't a
        season score: racing more doesn't earn a higher place, and beating strong boats counts for more than beating weak ones.
        They're worked out again every Tuesday.
      </p>

      <section>
        <h2 class="mb-1 text-base font-semibold text-slate-900">Reading them</h2>
        <ul class="list-disc space-y-1 pl-5">
          <li>
            <strong>Rating.</strong> A boat rated 100 points above another should beat it in 64% of races, and one 200 above in 76%.
            1500 is the average ranked skipper, or in team racing the average ranked team.
          </li>
          <li>
            <strong>±</strong> and the bar next to it: 80% sure that the true rating is in there. When two bars overlap, the order
            of those two could easily be the other way round.
          </li>
          <li><strong>Likely place.</strong> 80% sure that the true position is in this range.</li>
        </ul>
      </section>

      <section>
        <h2 class="mb-1 text-base font-semibold text-slate-900">Who is ranked</h2>
        <ul class="list-disc space-y-1 pl-5">
          <li><strong>Skippers, crews and pairs</strong> with 15 or more races in the last 12 months, who have raced this school year.</li>
          <li>
            <strong>Teams</strong> with a skipper who has sailed 6 or more races for them this school year. A team is rated with its
            best two skippers and best two crews, whoever sails on the day. The women's ranking is for teams that have sailed a women's
            regatta in the last 12 months.
          </li>
          <li><strong>Team racing</strong> takes 10 or more team races in the last 12 months.</li>
          <li>
            Until November, last spring's races count as this school year's, except for sailors who have graduated or left for
            another team.
          </li>
        </ul>
      </section>

      <section>
        <h2 class="mb-1 text-base font-semibold text-slate-900">How it works</h2>
        <p>
          A boat's strength is its skipper, its crew, its team and its conference added together, plus how fast it happened to be that
          weekend and a little for sailing at home. The ratings are the numbers that best explain the finishing orders of every race at
          once. So a result against another conference moves everyone who has raced either boat, and your rating can change in a week
          you didn't race.
        </p>
        <p class="mt-2">
          Everyone starts out average and has to race their way up or down. One great weekend moves a rating some of the way, and
          a great season most of it. OCS, DSQ, DNF and the like count as last. DNS, DNC, redress and breakdowns don't count.
        </p>
      </section>

      <section>
        <h2 class="mb-1 text-base font-semibold text-slate-900">Crews</h2>
        <p>
          Most crews sail with one or two skippers on one team, so results alone can't fully tell what the crew adds. A crew's
          rating is their own effect on the boat, plus a share of how good their usual skippers are (12%) and of their team's
          strength (25%). Nobody is overlooked for sailing with only one skipper. Crew positions are less certain than skippers',
          and their likely places show it.
        </p>
      </section>

      <section>
        <h2 class="mb-1 text-base font-semibold text-slate-900">How accurate they are</h2>
        <p class="mb-2">
          Tested by predicting regattas from only what had happened before them. For every two boats that met in a race, this is how
          often the one rated higher finished ahead. The boats at nationals are so close that about 65% is as good as it could be there.
        </p>
        <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
          <table class="text-[13px] leading-5">
            <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" class="px-2 py-1 text-left">Since 2022</th>
                <th scope="col" class="px-2 py-1 text-right">Regattas</th>
                <th scope="col" class="px-2 py-1 text-right">Right</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="a in accuracy" :key="a.kind">
                <td class="px-2 py-1">{{ a.kind }}</td>
                <td class="px-2 py-1 text-right text-slate-600 tabular-nums">{{ a.regattas }}</td>
                <td class="px-2 py-1 text-right tabular-nums">{{ a.right }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mt-2">
          The team ranked first before each of the last 10 fleet racing national championships won 7 of them, and the winner was in the top
          three of 9.
        </p>
      </section>

      <section>
        <h2 class="mb-1 text-base font-semibold text-slate-900">What they don't know</h2>
        <ul class="list-disc space-y-1 pl-5">
          <li>Wind, boats and who was sailing hurt. Someone who only sails in light air is rated on those races.</li>
          <li>Sailors new to college racing until they've raced: high school results aren't in here.</li>
          <li>
            That two profiles are the same person. If you have two on this site, your races are split between them: ask one of the
            site's admins to merge them.
          </li>
        </ul>
      </section>
    </article>
  </div>
</template>
