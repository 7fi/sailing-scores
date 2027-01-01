<script setup lang="ts">
/** On the profile: notifications about the team's chat, on the device it's open on. */
const { state, turnOn, turnOff } = usePush()
const action = useAction()
</script>

<template>
  <section v-if="state !== 'checking'" id="device" class="scroll-mt-16">
    <SectionHeading>Chat notifications on this device</SectionHeading>
    <div class="text-[13px] text-slate-600">
      <PushInstallSteps v-if="state === 'install'" />
      <p v-else-if="state === 'blocked'">They're blocked. Allow notifications for this site in your browser's or phone's settings, then reload this page.</p>
      <p v-else-if="state === 'unavailable'">This browser can't show notifications.</p>
      <template v-else>
        <p>
          {{ state === 'on' ? "They're on: you hear about new messages in your team's chat at any time of day." : "Hear about new messages in your team's chat, even when the site is closed." }}
          You can mute a channel from the channel itself.
        </p>
        <button type="button" class="btn mt-1" :disabled="action.pending.value" @click="action.run(state === 'on' ? turnOff : turnOn)">
          {{ state === 'on' ? 'Turn off' : 'Turn on' }}
        </button>
      </template>
    </div>
    <FormErrors :errors="action.errors.value" class="mt-1" />
  </section>
</template>
