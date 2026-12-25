<script setup lang="ts">
import { follow, unfollow } from '~/services/profiles'

/**
 * Follow or unfollow a sailor. `text` is the small form for lists, which signed-out visitors don't
 * see; the full button sends them to log in. Nothing shows for your own sailor.
 */
const props = withDefaults(defineProps<{ slug: string; name: string; text?: boolean }>(), { text: false })
const emit = defineEmits<{ changed: [] }>()

const route = useRoute()
const me = useMe()
const following = computed(() => me.value.following.includes(props.slug))
const action = useAction()

async function toggle() {
  const { slug } = props
  const on = !following.value
  if (!(await action.run(() => (on ? follow(slug) : unfollow(slug))))) return
  me.value.following = on ? [...me.value.following, slug] : me.value.following.filter((s) => s !== slug)
  emit('changed')
}
</script>

<template>
  <template v-if="me.sailor?.slug !== slug">
    <button
      v-if="me.user"
      type="button"
      :class="text ? ['btn-link !text-xs', following && '!text-slate-500'] : ['btn', !following && 'btn-primary']"
      :aria-pressed="following"
      :aria-label="`Follow ${name}`"
      :title="action.errors.value[0] ?? (following ? `Unfollow ${name}` : undefined)"
      :disabled="action.pending.value"
      @click="toggle"
    >
      {{ action.errors.value.length ? 'Try again' : following ? 'Following' : 'Follow' }}
    </button>
    <NuxtLink v-else-if="!text" :to="{ path: '/login', query: { next: route.fullPath } }" class="btn btn-primary hover:no-underline">Follow</NuxtLink>
  </template>
</template>
