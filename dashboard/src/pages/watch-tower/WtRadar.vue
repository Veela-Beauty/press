<!-- A skill-audit radar (prototype PRS-SP-36, from Sanad EOI's SkillRadarChart): rings at a quarter, half, three
quarters and full; grey is now, dashed blue is with the waiting change. -->
<template>
	<svg width="480" height="300" role="img" :aria-label="label">
		<polygon v-for="f in [0.25, 0.5, 0.75, 1]" :key="f" :points="ring(f)" fill="none" stroke="#e9eaec" />
		<g v-for="(part, i) in parts" :key="part.name">
			<line :x1="CX" :y1="CY" :x2="spoke(i)[0]" :y2="spoke(i)[1]" stroke="#e9eaec" />
			<text :x="tag(i)[0]" :y="tag(i)[1]" text-anchor="middle" dominant-baseline="middle" font-size="12" fill="#525a64">
				{{ part.name }} {{ part.value }}/{{ part.max }}
			</text>
		</g>
		<polygon :points="toPoints(parts)" fill="rgba(91,107,123,.25)" stroke="#5b6b7b" stroke-width="2" />
		<polygon v-if="withParts" :points="toPoints(withParts)" fill="none" stroke="#2a78d6" stroke-width="2" stroke-dasharray="5 4" />
	</svg>
</template>

<script setup>
import { radarPoints } from './harvest';

const props = defineProps({
	parts: { type: Array, required: true },
	withParts: { type: Array, default: null },
	label: { type: String, default: '' },
});
const R = 95;
const CX = 235;
const CY = 155;
const full = (scale) => props.parts.map((p) => ({ ...p, value: p.max * scale }));
const join = (pts) => pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
const ring = (f) => join(radarPoints(full(f), 'value', { r: R, cx: CX, cy: CY }));
const spoke = (i) => radarPoints(full(1), 'value', { r: R, cx: CX, cy: CY })[i];
const tag = (i) => radarPoints(full(1), 'value', { r: R * 1.3, cx: CX, cy: CY })[i];
const toPoints = (parts) => join(radarPoints(parts, 'value', { r: R, cx: CX, cy: CY }));
</script>
