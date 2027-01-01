<script setup lang="ts">
useSeoMeta({ title: 'Privacy policy' })
const config = useRuntimeConfig()
const site = config.public.siteName
</script>

<template>
  <article class="max-w-2xl space-y-4 text-sm leading-6 text-slate-700">
    <header>
      <h1 class="text-xl font-bold tracking-tight text-slate-900">Privacy policy</h1>
      <p class="text-[13px] text-slate-500">Last updated January 1, 2027</p>
    </header>

    <p>
      {{ site }} publishes results of college sailing regattas. This page explains what it stores about you, who can see it,
      and which other services your browser talks to while you use the site.
    </p>

    <section>
      <h2 class="mb-1 text-base font-semibold text-slate-900">Sailing results</h2>
      <p>
        Regatta results are public records. For each sailor the site shows their name, team, class year and the races they
        sailed, as published by the regattas' scorers. From those the site works out rankings, stats and how two sailors did
        against each other, which are public too. If a record is yours, you can link it to your account and correct your
        name and class year in your settings. For the national championships, the people who run the site can add how a team
        or sailor got in or that they aren't going, which is public too.
      </p>
    </section>

    <section>
      <h2 class="mb-1 text-base font-semibold text-slate-900">Your account</h2>
      <ul class="list-disc space-y-1 pl-5">
        <li>When you register we store your name, your email address and your password, which is kept only as a secure hash.</li>
        <li>
          While you are logged in, the site keeps a session: a cookie in your browser, and on our side the time it started,
          your IP address and your browser's name, so the session can be checked and ended.
        </li>
        <li>
          You have a public profile only if you link a sailor to your account: the sailor's, which then also shows the
          teams you manage and the regattas you score. Without one, no public page shows your name. Your team sees it in
          its private pages, and the people you manage or score regattas with see it there.
        </li>
        <li>
          Who you follow is only shown to you. It decides whose results are on your home and Following pages, and the
          people you follow aren't told. You can follow sailors without an account too, and then the list is in your browser
          (see Cookies and storage).
        </li>
        <li>
          Your email address is not public. Only you and the site's admins can see it, and a team's managers see it when you
          ask to link a sailor on their team, when you ask to manage it, or when they add you as a manager.
        </li>
        <li>
          After you register we ask whether you sail, coach or follow sailors. We keep the answer, or that you skipped it, only
          to decide what your home page suggests. Nobody else sees it.
        </li>
        <li>
          If you ask to manage a team, we keep the request: the role, your note, and what was decided. The site's admins and
          the team's managers see it while it's open, with your name and email address, whether you've confirmed the
          address, when you made your account, and the sailor and teams it's linked to, so that they can tell who you are.
        </li>
      </ul>
    </section>

    <section>
      <h2 class="mb-1 text-base font-semibold text-slate-900">Email</h2>
      <p>
        We write to your email address to confirm that it's yours, to let you set a new password when someone asks for one,
        and, once you've confirmed it, to tell you about practices, rosters, sailor claims and requests to manage a
        team, and about results if you ask for them. You choose which of those notifications you get in your
        <NuxtLink to="/settings#notifications">settings</NuxtLink>, and the link at the end of each one stops them. We keep a
        list of which ones you were sent and when, so that you don't get any twice. The same goes for notifications on your
        phone or other devices, if you turn those on. We don't send advertising, and we don't
        track whether you open an email or what you click in it.
      </p>
      <p class="mt-2">
        <a href="https://aws.amazon.com/ses/" rel="noopener">Amazon SES</a>, part of Amazon Web Services, delivers our email,
        so it receives your address and what the email says. That can include details from your team's private pages, such as
        when and where a practice is. If your address doesn't take our email, or you mark one as spam, it may remember the
        address so as not to write to it again.
      </p>
    </section>

    <section>
      <h2 class="mb-1 text-base font-semibold text-slate-900">Private team pages</h2>
      <p>
        A team can turn on private pages for its own chat and events. We store the messages, the events with their notes
        and rosters, whether you said you're going to a practice and who you're paired with there, and how far you have
        read in each channel. If a message names you after an @, we store that it's for you. Only the team's managers and the sailors on its roster can open them, and a private channel
        only the people in it. A regatta's sailors-only chat is for the sailors on its roster, and the team's coaches can't
        open it. None of it appears on the public site. The site's admins have no page for reading it, but
        it is not encrypted from the people who run the database. When you delete a message its text is erased.
      </p>
      <p class="mt-2">
        The team's managers can note who came to each practice, was late, missed it or was excused, including sailors who
        don't have an account. You can see your own; only the managers see everyone's. For the cars to an event we store
        whose they are, who drives and rides in them, and when and where they leave, which the whole team can see. That
        can include the name of a driver who isn't on the team, such as a parent, if someone types it in.
      </p>
      <p class="mt-2">
        For regattas we store who is in the team's lineup, and which weekends you said you can't make with the reason, if you
        gave one. The team's managers can answer that for you too. Only you and the managers see your weekends and reasons.
        The whole team sees a regatta's lineup, roster and cars once the managers publish them. Until then only they do.
      </p>
      <p class="mt-2">
        If you choose Add to calendar, we make a private address for your calendar program to read your team's events from,
        with their notes, places and links. It needs no password, so anyone you give the address to can read them, and so can
        the company behind your calendar, such as Google, Apple or Microsoft. It only ever has what you may see at that moment. You can
        replace the address at any time, which ends the old one.
      </p>
      <p class="mt-2">
        If you turn on notifications on a device, we store an address that your browser's maker gives us for it (Apple,
        Google, Microsoft or Mozilla), and what you chose to hear about, in all and for single channels. Each notification goes
        through that company, encrypted so that only your browser can read what it says. The company can see that one was sent
        and when. They show on your screen like any other, so turn off previews on your phone if others can see it. Turning
        them off or logging out deletes the address. They go on if your login only runs out because you haven't
        visited for a while.
      </p>
    </section>

    <section id="contact" class="scroll-mt-16">
      <h2 class="mb-1 text-base font-semibold text-slate-900">When you write to us</h2>
      <p>
        If you send something from the <NuxtLink to="/contact">Contact</NuxtLink> page, we keep what you wrote, whether it's a
        problem, a question or an idea, and when. We also keep your email address if you give one, the page you came from unless
        you untick it, and which account is yours if you're logged in. The site's admins read it, and it's in the email that tells
        them about it. It stays until an admin deletes it, also if you delete your account, which then isn't connected to it any
        more. Write to us if you want it gone sooner. So that nobody can send too many, the server counts them by IP address in
        its memory, and doesn't store that.
      </p>
      <p class="mt-2">What you write in our Discord server goes to <a href="https://discord.com/privacy" rel="noopener">Discord</a>, not through this site.</p>
    </section>

    <section id="visits" class="scroll-mt-16">
      <h2 class="mb-1 text-base font-semibold text-slate-900">Counting visits</h2>
      <p>
        We count how many people use the site and what they look at, to see what needs work and to tell possible sponsors how
        many visitors there are. Sponsors would only get totals. We don't count who you are: your browser gets a random number, and we never
        connect it to your account, name or email address. We don't record your screen or what you type.
      </p>
      <p class="mt-2">For each visit we count:</p>
      <ul class="list-disc space-y-1 pl-5">
        <li>
          The pages you open, when, and for how long. That includes whose results or which team's page it was, but not what you
          searched for. For a team's private pages, and for managing regattas, it's only the kind of page, such as “a team's
          chat”: not which team, and nothing that's on it.
        </li>
        <li>That you followed a sailor or turned on advanced stats, but not which sailor.</li>
        <li>Your browser, your kind of device, and roughly where you are, such as the city.</li>
        <li>Which site or link brought you here.</li>
      </ul>
      <p class="mt-2">
        <a href="https://posthog.com/privacy" rel="noopener">PostHog</a> keeps these counts for us. Your browser sends them
        there, so PostHog sees your IP address. It works out roughly where you are from it and doesn't keep it with the counts.
      </p>
      <VisitSwitch class="mt-2" />
    </section>

    <section>
      <h2 class="mb-1 text-base font-semibold text-slate-900">Cookies and storage</h2>
      <p>
        There are four cookies: the session cookie, set when you log in and removed when you log out, one that remembers
        whether you chose light or dark mode, one that remembers that you turned on advanced stats, and one with the random
        number your visits are counted under, or that you don't want them counted. The last three are kept for a year. There
        is no advertising, and nothing is sold or shared for marketing.
      </p>
      <p class="mt-2">Your browser also keeps these in its own storage for the site, where only someone using the same browser finds them:</p>
      <ul class="list-disc space-y-1 pl-5">
        <li>
          The sailors you follow without an account. The list is sent to us when a page needs their results, and we don't store it. When
          you log in or register, they're added to your account and the list is removed from the browser.
        </li>
        <li>
          The scores you last saw at a regatta that's being sailed, to show what's new when you come back. They stay in the browser
          and are removed after two weeks, or sooner once you've seen the final scores.
        </li>
        <li>If you score regattas, race results you typed in and haven't saved yet.</li>
        <li>That you have seen the privacy notice.</li>
        <li>While your visits are counted, which pages belong to one visit. It's gone when you close the tab.</li>
        <li>If you turned on notifications, for which account. If you said not now, that you did.</li>
      </ul>
      <p class="mt-2">Clearing this site's data in your browser removes all of it.</p>
    </section>

    <section>
      <h2 class="mb-1 text-base font-semibold text-slate-900">Other services</h2>
      <p>Some pages load data straight from other services, which see your IP address like any website you visit:</p>
      <ul class="list-disc space-y-1 pl-5">
        <li>
          <a href="https://open-meteo.com" rel="noopener">Open-Meteo</a> for weather and forecasts (venue and regatta
          pages).
        </li>
        <li><a href="https://www.esri.com" rel="noopener">Esri</a> for map tiles (venue pages).</li>
      </ul>
      <p class="mt-2">PostHog, which counts visits on every page, is described under <a href="#visits">Counting visits</a>.</p>
    </section>

    <section>
      <h2 class="mb-1 text-base font-semibold text-slate-900">Your choices</h2>
      <p>
        You can change your name and class year at any time in your <NuxtLink to="/settings">settings</NuxtLink>, and stop
        following sailors from your <NuxtLink to="/following">Following</NuxtLink> page, with an account or without.
      </p>
      <p id="delete" class="mt-2 scroll-mt-16">
        You can delete your account yourself, at the end of your <NuxtLink to="/settings#delete">settings</NuxtLink>. It asks
        for your password, and it can't be undone. It removes your name, email address and password, your sessions, who you
        follow, your calendar address, your notification settings and devices, the list of what we sent you, your requests to
        manage a team, your roles in managing teams and scoring regattas, and whether you said you're going to practices.
      </p>
      <p class="mt-2">What others rely on stays, as if you never had an account:</p>
      <ul class="list-disc space-y-1 pl-5">
        <li>Regatta results, as part of the public record. If you linked a sailor, the sailor's page stays with the name and class year it has, and can be linked again.</li>
        <li>That sailor's place on the team's private pages: rosters, lineups, pairs, cars, who came to practice, and the weekends you said you can't make, with the reasons. Take those back first if you want them gone.</li>
        <li>Messages you wrote to your team, without your name. Delete those first if you want them gone.</li>
        <li>Regattas, practices and lineups you made, without saying that it was you.</li>
      </ul>
      <p class="mt-2">You can stop your visits from being counted under <a href="#visits">Counting visits</a>.</p>
    </section>
  </article>
</template>
