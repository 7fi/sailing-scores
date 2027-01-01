<script setup lang="ts">
useSeoMeta({ title: 'How the rankings work' })

/** From the tables in ratings/README.md, which are made by `python -m ratings.backtest`. Update both together. */
const accuracy = [
  { kind: 'Fleet racing, all', regattas: 274, right: '71%' },
  { kind: 'National championships', regattas: 10, right: '64%' },
  { kind: 'National semifinals', regattas: 20, right: '71%' },
  { kind: 'Conference championships', regattas: 115, right: '76%' },
  { kind: 'Interconference regattas', regattas: 129, right: '69%' },
  { kind: 'Singlehanded', regattas: 84, right: '67%' },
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
            1500 is the average ranked skipper, or on the singlehanded and team racing lists the average of those ranked there.
          </li>
          <li>
            <strong>Likely range.</strong> Results can't settle the exact order. The numbers are the best and the worst place someone
            could really deserve: there's an 80% chance they belong somewhere in between. The dot is where they're ranked, and
            a longer line means we're less sure. When two ranges overlap, those two could easily be the other way round.
          </li>
          <li>
            <strong>Why the dot isn't in the middle.</strong> A rating could be off by about as much either way, but places aren't
            evenly spaced. On December 29, 2026 the 2nd skipper was rated 2076, give or take 65 points. Only one skipper was
            rated within 65 points above, and 16 were within 65 below, so the likely range was 1st to 21st: hardly any places to
            gain, and many to lose. The line reaches further to the side where more people are rated close by.
          </li>
          <li>
            <strong>±</strong>, on team pages and profiles, says the same about the rating: 80% sure that the true one is that close.
          </li>
          <li>
            <strong>What a regatta did.</strong> A profile shows how many points each regatta moved the sailor's rating, compared to not
            having sailed it. It's about what was expected of them. A skipper rated far above everyone there should win nearly every
            race, so winning the regatta with a couple of bad races can still cost them points, and a middling result against
            strong boats can earn some. Team races don't count.
          </li>
          <li>
            <strong>Past rankings.</strong> The dots at the top are every ranking so far. Click one to see the rankings as they were
            that day, from only what had happened by then.
          </li>
        </ul>
      </section>

      <section>
        <h2 class="mb-1 text-base font-semibold text-slate-900">Who is ranked</h2>
        <ul class="list-disc space-y-1 pl-5">
          <li>
            <strong>Skippers, crews and pairs</strong> with 15 or more fleet races in the last 12 months, who have raced this school year.
          </li>
          <li>
            <strong>Singlehanded</strong> takes 10 or more singlehanded races in the last 12 months. Those don't count toward the 15 for skippers.
          </li>
          <li>
            <strong>Teams</strong> with a skipper who has sailed 6 or more races for them this school year. A team is rated with its
            best two skippers and best two crews, whoever sails on the day.
          </li>
          <li>
            <strong>Women's team rankings</strong> have the teams that have sailed a women's regatta in the last 12 months, rated with their
            best two women skippers and two women crews.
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
          Neither do keelboats with crews of two or more, or match races.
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
        <h2 class="mb-1 text-base font-semibold text-slate-900">Singlehanded</h2>
        <p>
          Someone alone in the boat is much the same skipper as with a crew, so a singlehanded rating is their skipper rating plus how much
          better or worse they do alone. A regatta of either kind moves both ratings, its own kind the most. That was right about who would finish
          ahead 69% of the time at 135 singlehanded regattas, against 65% going by their skippering alone.
        </p>
      </section>

      <section>
        <h2 class="mb-1 text-base font-semibold text-slate-900">Women's rankings</h2>
        <p>
          Teams have a women's ranking. Skippers and crews have one rating and one list, from open and women's regattas together. Most
          women who sail women's regattas race both, so there's more to go on. Tested on 148 women's regattas, it was right about who
          would finish ahead more often than a rating from women's regattas alone, 69% of the time against 68%.
        </p>
      </section>

      <section>
        <h2 class="mb-1 text-base font-semibold text-slate-900">Team racing</h2>
        <p>
          Teams have a separate team racing rating. It starts from how strong the team is at fleet racing and moves with who beat whom in
          team races, open and women's apart. Team races don't change any fleet racing ranking. Skippers and crews don't have a team racing
          rating: three boats win or lose together, and the same three skippers sail nearly 90% of a team's races at a regatta, so
          results say little about who made the difference.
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
          The team ranked first before each of the last 10 fleet racing national championships won 6 of them, and the winner was in the top
          three of 9.
        </p>
      </section>

      <!-- The figures are from the README's Expected finishes, made by `npm run expected-finish:check`. Update both together. -->
      <section id="expected">
        <h2 class="mb-1 text-base font-semibold text-slate-900">Expected finishes</h2>
        <p>
          The page of a coming regatta has the order its teams are likely to finish in. We don't know who will sail, so a team is rated by who
          it could send: its best two skippers and crews who aren't needed at a bigger regatta that weekend, together with how good the
          sailors it has lately sent to regattas like this one are. A second boat gets the next two. Team racing goes by the team racing ranking.
        </p>
        <ul class="mt-2 list-disc space-y-1 pl-5">
          <li><strong>Likely places.</strong> A team should finish somewhere on the line 8 times in 10. It's wide because one weekend can go many ways.</li>
          <li><strong>Top 3.</strong> The chance of finishing first, second or third.</li>
          <li>
            <strong>How accurate it is.</strong> Tested on 643 regattas since fall 2024, it had 78% of pairs of boats in the right order in fleet
            racing, and nearly 80% in team racing. The winner was one of its first three at about 3 in 4 of them.
          </li>
          <li>
            <strong>When there's none.</strong> It needs at least 6 boats and most of the field to be known. First-year, singlehanded,
            one-division, keelboat and match racing regattas don't have one.
          </li>
        </ul>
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
