<script setup lang="ts">
import { follow, unfollow } from '~/services/profiles'
import { KEPT_FOLLOWS_MAX } from '~~/shared/validation/constants'

/**
 * Follow or unfollow a sailor, on the account or without one in this browser. `text` is the small form for
 * lists. Nothing shows for your own sailor.
 */
const props = withDefaults(defineProps<{ slug: string; name: string; text?: boolean }>(), { text: false })
const emit = defineEmits<{ changed: [] }>()

const route = useRoute()
const me = useMe()
const { sailors, kept } = useFollows()
const following = computed(() => sailors.value.includes(props.slug))
const action = useAction()

/** Why it didn't work, on a card by the button, and whether an account would help. */
const problem = ref<{ text: string; account: boolean } | null>(null)
const { anchor, card, open, show, hide } = usePopCard()
function fail(text: string, account = false) {
  problem.value = { text, account }
  show()
}

async function toggle() {
  const { slug } = props
  const on = !following.value
  hide()
  problem.value = null
  if (me.value.user) {
    let loggedOut = false
    const save = () =>
      (on ? follow(slug) : unfollow(slug)).catch((e) => {
        loggedOut = e?.statusCode === 401
        throw e
      })
    if (!(await action.run(save))) {
      // In another tab, or the session ran out. From here on the buttons show this browser's own list.
      if (loggedOut) await refreshMe()
      return fail(loggedOut ? "You've been logged out." : action.errors.value[0]!, loggedOut)
    }
    me.value.following = on ? [...me.value.following, slug] : me.value.following.filter((s) => s !== slug)
  } else {
    const refused = kept.set(slug, on)
    if (refused === 'full') return fail(`Without an account you can follow ${KEPT_FOLLOWS_MAX} sailors.`, true)
    if (refused) return fail("Your browser won't let this site keep a list, so following needs an account.", true)
  }
  if (on) countUse('followed a sailor')
  emit('changed')
}
</script>

<template>
  <template v-if="me.sailor?.slug !== slug">
    <button
      ref="anchor"
      type="button"
      :class="text ? ['btn-link !text-xs', following && '!text-slate-500'] : ['btn', !following && 'btn-primary']"
      :aria-pressed="following"
      :aria-label="`Follow ${name}`"
      :title="following ? `Unfollow ${name}` : undefined"
      :disabled="action.pending.value"
      @click="toggle"
    >
      <!-- As wide as its longest label: who a browser follows is only known once the page is up. -->
      <span class="grid text-center">
        <span class="invisible col-start-1 row-start-1" aria-hidden="true">Following</span>
        <span class="col-start-1 row-start-1">{{ problem && !problem.account ? 'Try again' : following ? 'Following' : 'Follow' }}</span>
      </span>
    </button>
    <PopCard v-if="open && problem" ref="card" :anchor="anchor" role="alert">
      {{ problem.text }}
      <template v-if="problem.account">
        <NuxtLink :to="{ path: '/login', query: { next: route.fullPath } }">Log in</NuxtLink> or
        <NuxtLink :to="{ path: '/register', query: { next: route.fullPath } }">register</NuxtLink>.
      </template>
    </PopCard>
  </template>
</template>
