<!-- Infrastructure > Secrets (prototype secrets-tab-unlock, approved 11 Dec): locked until the press, a grey outline
     while the vault loads, then our vault (Infisical) inside the tab; "cannot reach" when its page never arrives. -->
<template>
  <div class="relative min-h-0 flex-1">
    <!-- No frame before the press, so nothing is loaded from the vault. No sandbox; the vault may ask for a passkey -->
    <iframe
      v-if="state === 'loading' || state === 'open'"
      ref="frame"
      :src="url"
      title="Secrets"
      class="absolute inset-0 h-full w-full border-0"
      allow="publickey-credentials-get *; publickey-credentials-create *"
      @load="onLoad"
    />

    <!-- The outline lies over the loading frame -->
    <div v-if="state === 'loading'" class="absolute inset-0 flex flex-col overflow-hidden bg-white" role="status">
      <div class="flex h-14 shrink-0 animate-pulse items-center border-b border-gray-100 px-3 motion-reduce:animate-none md:h-16 md:px-4">
        <div class="h-4 w-28 rounded bg-gray-100" />
        <div class="ml-36 hidden gap-4 md:flex">
          <div v-for="n in 3" :key="n" class="h-3 w-36 rounded bg-gray-100" />
        </div>
        <div class="ml-auto h-8 w-8 rounded bg-gray-100" />
      </div>
      <div class="flex min-h-0 flex-1">
        <div class="hidden w-64 shrink-0 animate-pulse space-y-7 border-r border-gray-100 p-5 motion-reduce:animate-none md:block">
          <div v-for="n in 6" :key="n" class="h-3 rounded bg-gray-100" :class="['w-36', 'w-32', 'w-24'][n % 3]" />
        </div>
        <div class="min-w-0 flex-1 p-3 md:px-10 md:py-7">
          <p class="text-base text-gray-600">{{ __('Opening the vault. The first time can take 2 minutes.') }}</p>
          <div class="animate-pulse motion-reduce:animate-none">
            <div class="mt-5 h-6 w-48 rounded bg-gray-100 md:w-60" />
            <div class="mt-5 flex justify-between gap-2 md:mt-9">
              <div class="h-9 w-36 rounded bg-gray-100" />
              <div class="hidden h-9 flex-1 rounded bg-gray-100 md:block" />
              <div class="h-9 w-28 rounded bg-gray-100" />
            </div>
            <div class="mt-5 divide-y divide-gray-100 border-y border-gray-100">
              <div v-for="n in 7" :key="n" class="space-y-3 px-3 py-4 md:flex md:justify-between md:space-y-0 md:py-5">
                <div class="h-3 rounded bg-gray-100" :class="['w-28', 'w-36', 'w-44'][n % 3]" />
                <div class="h-3 w-32 rounded bg-gray-100 md:mr-80" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Locked, or cannot reach: one card, one button -->
    <div v-else-if="state !== 'open'" class="absolute inset-0 overflow-auto">
      <div class="mx-4 mt-14 rounded-lg border border-gray-200 px-6 pb-6 pt-8 text-center md:mx-auto md:mt-40 md:w-[360px]">
        <span class="inline-flex rounded-lg bg-gray-100 p-3 text-gray-900">
          <lucide-lock-keyhole v-if="state === 'locked'" class="h-6 w-6" />
          <lucide-unplug v-else class="h-6 w-6" />
        </span>
        <template v-if="state === 'locked'">
          <p class="my-4 text-base text-gray-900">{{ __('Passwords and keys of our servers and apps') }}</p>
          <Button variant="solid" class="!h-11 w-full md:!h-8" :label="__('Open Secrets')" @click="open" />
          <p class="mt-3 text-sm text-gray-600">{{ __('Needs Tailscale. Passkey at sign-in.') }}</p>
        </template>
        <template v-else>
          <h3 class="mt-4 text-lg font-semibold text-gray-900">{{ __('Cannot reach the vault') }}</h3>
          <p v-if="blocked" class="mb-4 mt-1 text-base text-gray-900">
            {{ __('Your browser has Local network off for this panel. Click the icon left of the address, turn it on, then try again.') }}
          </p>
          <p v-else class="mb-4 mt-1 text-base text-gray-900">{{ __('Turn on Tailscale on this device.') }}</p>
          <Button variant="solid" class="!h-11 w-full md:!h-8" :label="__('Try again')" @click="open" />
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { Button } from 'frappe-ui';
import { __ } from './i18n';

const props = defineProps({ url: { type: String, required: true } });
// true while the vault is on screen: the tab row then offers "Open full screen"
const emit = defineEmits(['opened']);

// Our front on the vault (sanadeoi-infra sanad-prod/infisical-brand, brand.js) posts this from the vault's own pages. A
// refused address ("Forbidden") fires the frame's load event too, and says nothing.
const ARRIVED = 'accurate-secrets:page';
const SILENCE_AFTER_LOAD = 3000;
const LIMIT = 150000; // one first load over Tailscale took 2 minutes

const state = ref('locked'); // locked, loading, open, unreachable
const frame = ref(null);
// Chrome asks the person before a page frames an address on their own network, and a Tailscale address (100.x) is one.
// A "Block" there stays, so the card then says where the switch is.
const blocked = ref(false);
let arrived = false;
let loaded = false;
let timers = [];

function settle(next) {
  timers.forEach(clearTimeout);
  timers = [];
  state.value = next;
  if (next === 'unreachable') readBlocked();
}

async function readBlocked() {
  try {
    blocked.value = (await navigator.permissions.query({ name: 'local-network-access' })).state === 'denied';
  } catch {
    blocked.value = false; // a browser without this permission
  }
}

function open() {
  arrived = false;
  loaded = false;
  settle('loading');
  // past the limit a page that did arrive is shown as it is
  timers.push(setTimeout(() => settle(arrived ? 'open' : 'unreachable'), LIMIT));
}

function onLoad() {
  if (state.value !== 'loading') return; // later page loads inside the open vault
  loaded = true;
  if (arrived) settle('open');
  else timers.push(setTimeout(() => settle('unreachable'), SILENCE_AFTER_LOAD));
}

function onMessage(event) {
  if (state.value !== 'loading' || event.data !== ARRIVED) return;
  if (event.origin !== new URL(props.url).origin || event.source !== frame.value?.contentWindow) return;
  arrived = true;
  if (loaded) settle('open');
}

watch(state, (s) => emit('opened', s === 'open'));
onMounted(() => window.addEventListener('message', onMessage));
onUnmounted(() => {
  window.removeEventListener('message', onMessage);
  timers.forEach(clearTimeout);
});
</script>
