<template>
  <!-- One stack of the Infrastructure Map: where it is, its web addresses, networks and containers. Esc or X closes. -->
  <aside
    class="absolute inset-y-0 right-0 z-10 flex w-[400px] max-w-full flex-col border-l border-gray-200 bg-white shadow-lg"
    role="dialog"
    aria-labelledby="infra-map-details-title"
  >
    <div class="flex items-start gap-2 border-b border-gray-200 px-4 py-3">
      <div class="min-w-0 flex-1">
        <h2 id="infra-map-details-title" ref="title" tabindex="-1" class="truncate text-base font-semibold text-gray-900 outline-none">{{ stack.name }}</h2>
        <p class="text-xs text-gray-500">{{ __('{0} · {1} of {2} running', [server, runningCount(stack), stack.containers.length]) }}</p>
      </div>
      <button
        type="button"
        class="flex h-7 w-7 items-center justify-center rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200"
        :aria-label="__('Close details')"
        @click="$emit('close')"
      >
        <lucide-x class="h-4 w-4" />
      </button>
    </div>

    <div class="flex-1 space-y-5 overflow-auto px-4 py-4 text-sm">
      <section>
        <h3 :class="H3">{{ __('Where it is') }}</h3>
        <p v-if="stack.loose" class="text-gray-700">{{ __('Started by hand, without a stack file') }}</p>
        <p v-else-if="stack.folder" class="break-all font-mono text-xs text-gray-800">{{ stack.folder }}</p>
        <p v-else class="text-gray-500">{{ __('The folder is not known') }}</p>
      </section>

      <section v-if="webList.length">
        <h3 :class="H3">{{ __('Web addresses') }}</h3>
        <div class="flex flex-wrap gap-1.5">
          <a v-for="w in webList" :key="w" :href="`https://${w}`" target="_blank" rel="noopener noreferrer" :class="TAG + ' text-blue-700 hover:underline'">{{ w }}</a>
        </div>
      </section>

      <section v-if="netList.length">
        <h3 :class="H3">{{ __('Networks') }}</h3>
        <div class="flex flex-wrap gap-1.5">
          <span
            v-for="n in netList"
            :key="n"
            :class="[TAG, nets[n] ? 'bg-blue-50 text-blue-800' : 'text-gray-700']"
            :title="shareTitle(n)"
          >{{ n }}</span>
        </div>
      </section>

      <section>
        <h3 :class="H3">{{ __('Containers') }}</h3>
        <table class="w-full text-left text-xs">
          <thead class="text-gray-500">
            <tr><th class="py-1 pr-2 font-medium">{{ __('Container') }}</th><th class="py-1 pr-2 font-medium">{{ __('Image') }}</th><th class="py-1 font-medium">{{ __('Needs') }}</th></tr>
          </thead>
          <tbody>
            <tr v-for="c in stack.containers" :key="c.id" class="border-t border-gray-100 align-top">
              <td class="py-1.5 pr-2">
                <span class="mr-1.5 inline-block h-1.5 w-1.5 rounded-full" :class="c.running ? 'bg-green-600' : 'bg-gray-400'" />
                <span class="text-gray-900">{{ c.name }}</span>
                <div v-if="ports(c)" class="mt-0.5 font-mono text-[11px] text-gray-500">{{ ports(c) }}</div>
              </td>
              <td class="max-w-[130px] break-all py-1.5 pr-2 font-mono text-gray-600">{{ shortImage(c.image) }}</td>
              <td class="py-1.5 text-gray-700">{{ c.needs.join(', ') }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  </aside>
</template>

<script setup>
import { computed, ref, watch, nextTick } from 'vue';
import { __ } from './i18n';
import { runningCount, webs, shortImage } from './infra-map';

const props = defineProps({
  stack: { type: Object, required: true },
  server: { type: String, required: true },
  nets: { type: Object, default: () => ({}) },
});
defineEmits(['close']);

const H3 = 'mb-1.5 text-xs font-semibold text-gray-500';
const TAG = 'rounded-md border border-gray-200 px-2 py-0.5 text-xs';

const webList = computed(() => webs(props.stack));
const netList = computed(() => [...new Set(props.stack.containers.flatMap((c) => c.networks))].sort());
// Published ports without the "every address" prefix; else the ports only other containers reach
function ports(c) {
  if (c.published.length) return c.published.map((p) => p.replace(/^0\.0\.0\.0:/, '')).join('  ');
  return c.inside.length ? __('inside only: {0}', [c.inside.join(' ')]) : '';
}

function shareTitle(n) {
  const others = (props.nets[n]?.length || 1) - 1;
  if (!others) return __('this stack only');
  return others === 1 ? __('shared with 1 other stack') : __('shared with {0} other stacks', [others]);
}

const title = ref(null);
watch(() => props.stack.name, async () => { await nextTick(); title.value?.focus(); }, { immediate: true });
</script>
