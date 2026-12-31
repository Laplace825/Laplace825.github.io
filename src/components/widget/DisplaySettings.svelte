<script lang="ts">
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import {
	getAppearance,
	getDefaultHue,
	getHue,
	hueToIndex,
	indexToHue,
	setAppearance,
	setHue,
} from "@utils/setting-utils";
import { onDestroy, type Snippet } from "svelte";
import { siteConfig } from "@/config";
import type { Appearance } from "@/types/config";

const { children }: { children: Snippet } = $props();
const defaultHue = getDefaultHue();
const presets = [28, 65, 116, 173, 207, 245];

let open = $state(false);
let appearance = $state(getAppearance());
let hue = $state(getHue());
const index = $derived(hueToIndex(hue));
let settings: HTMLDivElement;
let trigger: HTMLButtonElement;
let reveal: ViewTransition | undefined;

function clearReveal() {
	reveal = undefined;
	const root = document.documentElement;
	delete root.dataset.colorReveal;
	root.style.removeProperty("--reveal-center");
	root.style.removeProperty("--reveal-radius");
}

function cancelReveal() {
	if (!reveal) return;
	reveal.skipTransition();
	clearReveal();
}

onDestroy(cancelReveal);

function selectAppearance(value: Appearance) {
	cancelReveal();
	appearance = value;
	setAppearance(value);
}

function selectHue(value: number, origin?: HTMLElement) {
	cancelReveal();
	const root = document.documentElement;
	const apply = () => {
		hue = value;
		setHue(value);
	};
	// Keep dragging immediate. Only discrete Ceramic choices take a snapshot.
	if (
		!origin ||
		appearance !== "ceramic" ||
		!document.startViewTransition ||
		root.classList.contains("vt-active") ||
		root.dataset.winBlur === "1" ||
		matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		apply();
		return;
	}
	if (hue === value) return;
	const rect = origin.getBoundingClientRect();
	const x = rect.left + rect.width / 2;
	const y = rect.top + rect.height / 2;
	const radius = Math.hypot(
		Math.max(x, innerWidth - x),
		Math.max(y, innerHeight - y),
	);
	root.style.setProperty("--reveal-center", `${x}px ${y}px`);
	root.style.setProperty("--reveal-radius", `${radius}px`);
	root.dataset.colorReveal = "1";
	let transition: ViewTransition;
	try {
		transition = document.startViewTransition(() => {
			// A newer click or slider input can supersede this pending update.
			if (transition === reveal) apply();
		});
	} catch {
		clearReveal();
		apply();
		return;
	}
	reveal = transition;
	transition.ready.catch(() => {});
	transition.finished
		.catch(() => {})
		.finally(() => {
			if (transition === reveal) clearReveal();
		});
}

function closeOutside(event: Event) {
	if (open && !event.composedPath().includes(settings)) open = false;
}

function handleKey(event: KeyboardEvent) {
	if (open && event.key === "Escape") {
		open = false;
		trigger.focus();
	}
}
</script>

<svelte:window onclick={closeOutside} onfocusin={closeOutside} onkeydown={handleKey} />

<div bind:this={settings}>
	<button
		bind:this={trigger}
		type="button"
		id="display-settings-switch"
		class="btn-plain scale-animation rounded-lg h-11 w-11 active:scale-90"
		class:current-theme-btn={open}
		aria-label={i18n(I18nKey.appearance)}
		aria-expanded={open}
		aria-controls="display-setting"
		onclick={() => open = !open}
	>
		{@render children()}
	</button>
	<div
		id="display-setting"
		class="float-panel absolute right-4 text-90"
		class:float-panel-closed={!open}
		inert={!open}
	>
		<div class="setting-label" id="appearance-label">{i18n(I18nKey.appearance)}</div>
		<div class="c-pill-group" role="group" aria-labelledby="appearance-label">
			<button type="button" class="c-pill-seg" aria-pressed={appearance === "liquid-glass"}
				onclick={() => selectAppearance("liquid-glass")}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M12 2C9 6 5 10 5 14a7 7 0 0 0 14 0c0-4-4-8-7-12Z" />
					<path d="M8.5 14a3.5 3.5 0 0 0 3.5 3.5" />
				</svg>
				Liquid Glass
			</button>
			<button type="button" class="c-pill-seg" aria-pressed={appearance === "ceramic"}
				onclick={() => selectAppearance("ceramic")}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<ellipse cx="12" cy="7" rx="9.5" ry="3.5" />
					<path d="M2.5 7c0 5 2.5 9 6.5 11v1.5c1.5 1 4.5 1 6 0V18c4-2 6.5-6 6.5-11" />
				</svg>
				Ceramic
			</button>
		</div>

		{#if !siteConfig.themeColor.fixed}
			<div class="color-heading">
				<label for="colorSlider" class="setting-label">{i18n(I18nKey.themeColor)}</label>
				<output id="hueValue" for="colorSlider">#{index}</output>
			</div>
			<input id="colorSlider" class="c-hue-slider" type="range"
				min="0" max="255" step="1" value={index}
				oninput={(event) => selectHue(indexToHue(event.currentTarget.valueAsNumber))}
			/>
			<div class="presets">
				{#each presets as preset}
					<button type="button" class="swatch" style:--tone={indexToHue(preset)}
						aria-label={i18n(I18nKey.themeColor) + " #" + preset}
						aria-pressed={index === preset}
						onclick={(event) => selectHue(indexToHue(preset), event.currentTarget)}>
					</button>
				{/each}
				<button type="button" class="reset-color btn-regular"
					aria-label={i18n(I18nKey.resetColor)} title={i18n(I18nKey.resetColor)}
					disabled={hue === defaultHue} onclick={(event) => selectHue(defaultHue, event.currentTarget)}>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M4 10a8 8 0 1 1 1 6M4 4v6h6" />
					</svg>
				</button>
			</div>
		{/if}
	</div>
</div>

<style>
	#display-setting {
		width: min(21rem, 100vw - 2rem);
		padding: 1.25rem;
		max-height: calc(100dvh - 6.25rem);
		overflow-y: auto;
		--spring: var(--m-spring-fast, cubic-bezier(.34, 1.56, .64, 1));
	}
	:global(html[data-appearance="liquid-glass"]) #display-setting {
		background-color: color-mix(in oklch, var(--card-bg) 88%, transparent);
	}
	.setting-label {
		font-size: 0.9375rem;
		font-weight: 700;
	}
	svg {
		width: 1.25em;
		height: 1.25em;
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-width: 1.8;
	}
	.c-pill-group, .c-pill-seg, .color-heading, .presets {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.c-pill-group {
		margin-top: .65rem;
		border-radius: 99px;
		padding: 4px;
		background: var(--c-well, var(--btn-regular-bg));
	}
	.c-pill-seg {
		flex: 1;
		gap: .4rem;
		justify-content: center;
		border-radius: 99px;
		min-height: 2.5rem;
		font-size: .875rem;
		font-weight: 500;
		white-space: nowrap;
		transition: flex-grow 320ms var(--spring), transform 320ms var(--spring),
			background-color 140ms, color 140ms, box-shadow 140ms;
	}
	.c-pill-seg[aria-pressed="true"] {
		flex-grow: 1.12;
		color: var(--btn-content);
		background: var(--card-bg);
		box-shadow: var(--c-shadow-island, 0 2px 5px var(--glass-shadow));
		font-variation-settings: "GRAD" 40, "ROND" 100;
	}
	.c-pill-seg:hover {
		color: var(--btn-content);
	}
	.c-pill-seg:active, .swatch:active {
		transform: scale(.94);
		transition-duration: 75ms;
	}
	.color-heading {
		margin-top: 1.25rem;
	}
	output {
		font-size: .8125rem;
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		padding: .175rem .625rem;
		color: var(--btn-content);
		background: var(--btn-regular-bg);
		border-radius: 99px;
	}
	.c-hue-slider {
		display: block;
		appearance: none;
		width: 100%;
		height: 2.875rem;
		background: transparent;
		border-radius: 99px;
	}
	.c-hue-slider::-webkit-slider-runnable-track {
		height: 12px;
		background: var(--color-selection-bar);
		border-radius: 99px;
	}
	.c-hue-slider::-moz-range-track {
		height: 12px;
		background: var(--color-selection-bar);
		border-radius: 99px;
	}
	.c-hue-slider::-webkit-slider-thumb {
		appearance: none;
		margin-top: -4px;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--primary);
		box-shadow: 0 0 0 3px var(--card-bg), 0 2px 7px oklch(.24 .035 var(--hue) / .36);
		transition: transform 320ms var(--spring);
	}
	.c-hue-slider::-moz-range-thumb {
		width: 20px;
		height: 20px;
		border: 0;
		border-radius: 50%;
		background: var(--primary);
		box-shadow: 0 0 0 3px var(--card-bg), 0 2px 7px oklch(.24 .035 var(--hue) / .36);
		transition: transform 320ms var(--spring);
	}
	.c-hue-slider:active::-webkit-slider-thumb { transform: scale(1.15); }
	.c-hue-slider:active::-moz-range-thumb { transform: scale(1.15); }
	.swatch, .reset-color {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 50%;
	}
	.swatch::before {
		content: "";
		width: 1.375rem;
		height: 1.375rem;
		background: oklch(.69 .128 var(--tone));
		border-radius: inherit;
		transition: transform 320ms var(--spring);
	}
	.swatch:hover::before { transform: scale(1.1); }
	.swatch[aria-pressed="true"]::before {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.reset-color:disabled {
		cursor: default;
		opacity: .5;
	}
	#display-setting :focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
</style>
