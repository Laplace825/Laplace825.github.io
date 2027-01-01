<script lang="ts">
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import { seasons, type Season } from "@utils/seasons";
import {
	getAppearance,
	getDefaultHue,
	getHue,
	getSeason,
	hueToIndex,
	indexToHue,
	setAppearance,
	setHue,
	setSeason,
} from "@utils/setting-utils";
import { onDestroy, type Snippet } from "svelte";
import { siteConfig } from "@/config";
import type { Appearance } from "@/types/config";

const { children }: { children: Snippet } = $props();
let defaultHue = $state(getDefaultHue());
let season = $state(getSeason());
let forward = $state(true);
let automatic = $state(document.documentElement.dataset.seasonMode === "auto");
let ambient = $state(!document.documentElement.hasAttribute("data-ambient-paused"));
const presets = [28, 65, 116, 173, 207, 245];

let open = $state(false);
let appearance = $state(getAppearance());
let hue = $state(getHue());
const index = $derived(hueToIndex(hue));
let settings: HTMLDivElement;
let panel: HTMLDivElement;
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
	defaultHue = getDefaultHue();
	hue = getHue();
}

function selectHue(value: number, origin?: HTMLElement) {
	changePalette(origin, () => {
		hue = value;
		setHue(value);
	});
}

function selectSeason(value: Season | "auto", origin: HTMLElement) {
	const target = value === "auto" ? document.documentElement.dataset.calendarSeason : value;
	const changesColor = target !== season || (value === "auto" && hue !== defaultHue);
	// Pinning the current season changes the switch without repainting the sky.
	changePalette(changesColor ? origin : undefined, () => {
		setSeason(value);
		const next = getSeason();
		forward = seasons.indexOf(next) > seasons.indexOf(season);
		season = next;
		automatic = value === "auto";
		defaultHue = getDefaultHue();
		hue = getHue();
	});
}

function stepSeason(event: KeyboardEvent & { currentTarget: HTMLButtonElement }, index: number) {
	if (event.altKey || event.ctrlKey || event.metaKey) return;
	const count = seasons.length;
	const positions: Record<string, number> = {
		ArrowLeft: (index + count - 1) % count,
		ArrowRight: (index + 1) % count,
		Home: 0,
		End: count - 1,
	};
	const next = positions[event.key];
	if (next === undefined) return;
	event.preventDefault();
	const button = event.currentTarget.parentElement?.querySelectorAll("button")[next];
	button?.focus({ preventScroll: true });
	button?.click();
}

function toggleAmbient() {
	ambient = !ambient;
	document.documentElement.toggleAttribute("data-ambient-paused", !ambient);
	localStorage.setItem("ceramic-ambient", ambient ? "on" : "off");
}

function changePalette(origin: HTMLElement | undefined, apply: () => void) {
	cancelReveal();
	const root = document.documentElement;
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
	// Chrome hit-tests a captured page as <html>. Release the snapshot before
	// the next press so buttons and the range input keep their native handling.
	function interrupt(event: PointerEvent) {
		if (transition !== reveal || event.target !== root) return;
		if (event.type === "pointerover") {
			if (event.pointerType === "touch") transition.skipTransition();
			return;
		}
		const inside = (box: DOMRect) => event.clientX >= box.left && event.clientX <= box.right &&
			event.clientY >= box.top && event.clientY <= box.bottom;
		if (inside(rect)) return;
		if (inside(trigger.getBoundingClientRect()) || (open && inside(panel.getBoundingClientRect()))) {
			transition.skipTransition();
		}
	}
	window.addEventListener("pointerover", interrupt);
	window.addEventListener("pointermove", interrupt);
	transition.ready.catch(() => {});
	transition.finished
		.catch(() => {})
		.finally(() => {
			window.removeEventListener("pointerover", interrupt);
			window.removeEventListener("pointermove", interrupt);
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

{#snippet seasonOptions()}
	<div class="season-picker" class:forward
		style:--slot={seasons.indexOf(season)} role="group" aria-label={i18n(I18nKey.season)}>
		{#each seasons as item, i}
			<button type="button" data-choice={item} title={i18n(I18nKey[item])} aria-pressed={season === item}
				onkeydown={event => stepSeason(event, i)}
				onclick={event => selectSeason(item, event.currentTarget)}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{#if item === "spring"}
						{#each [0, 72, 144, 216, 288] as angle}
							<path transform={"rotate(" + angle + " 12 12)"} d="M12 12C3 5 10 0 12 3Q16 0 16 6Q16 9 12 12Z" />
						{/each}
						<circle cx="12" cy="12" r="2.2" />
					{:else if item === "summer"}
						<circle cx="12" cy="12" r="5" />
						<path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" />
					{:else if item === "autumn"}
						<path d="M4 15Q1 5 21 3Q20 23 8 19L5 17M2 22 16 9M10 14l.5-4M10 14l5-.25" />
					{:else}
						<path d="M12 1v22M9 3l3 3 3-3M9 21l3-3 3 3M2.5 6.5l19 11M2.5 17.5l19-11M3 10l4-1-1-4M18 19l-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1" />
					{/if}
				</svg>
				<span>{i18n(I18nKey[item])}</span>
			</button>
		{/each}
	</div>
{/snippet}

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
		bind:this={panel}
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

		{#if appearance === "ceramic"}
			<div class="color-heading setting-label">{i18n(I18nKey.season)}</div>
			{@render seasonOptions()}
			<div class="season-tools">
				<button type="button" class="follow-season" role="switch" aria-checked={automatic}
					onclick={event => selectSeason(automatic ? season : "auto", event.currentTarget)}>
					{i18n(I18nKey.autoSeason)}
					<span aria-hidden="true"></span>
				</button>
				<button type="button" class="ambient-switch" role="switch" aria-checked={ambient}
					onclick={toggleAmbient}>
					{i18n(I18nKey.ambientMotion)}
					<span aria-hidden="true"></span>
				</button>
			</div>
		{/if}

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
	.season-picker {
		--step: calc((100% - .375rem) / 4);
		position: relative;
		isolation: isolate;
		display: flex;
		align-items: center;
		margin-top: .65rem;
		background: var(--c-well);
		border-radius: 2rem;
		padding: .25rem;
		gap: .125rem;
	}
	/* One moving surface under four stationary targets, including at mobile widths. */
	.season-picker::before {
		content: "";
		position: absolute;
		inset-block: .25rem;
		left: calc(.25rem + var(--slot) * var(--step));
		right: calc(.25rem + (3 - var(--slot)) * var(--step));
		z-index: -1;
		pointer-events: none;
		border-radius: inherit;
		background: var(--c-surface);
		box-shadow: var(--c-shadow-island);
	}
	.season-picker button {
		display: flex;
		align-items: center;
		flex: 1;
		min-width: 0;
		min-height: 2.4rem;
		justify-content: center;
		padding: 0 .55rem;
		gap: .3rem;
		border-radius: 2rem;
		color: var(--c-ink-2);
		font-size: .875rem;
		font-weight: 600;
	}
	.season-picker [data-choice="spring"] { --petal: #a569c6; }
	.season-picker [data-choice="summer"] { --petal: #169d88; }
	.season-picker [data-choice="autumn"] { --petal: #da7029; }
	.season-picker [data-choice="winter"] { --petal: #438ddb; }
	.season-picker button:is(:hover, :focus-visible, [aria-pressed="true"]) { color: var(--c-ink-1); }
	.season-picker button svg {
		width: 1.25rem;
		height: 1.25rem;
		flex-shrink: 0;
		color: var(--petal);
		/* Animating fill from a currentColor mix to currentColor can crash
		   Chromium on hover. Keep the pigment fixed and pulse its opacity. */
		fill: currentColor;
		fill-opacity: .2;
	}
	:global(html.dark) .season-picker button svg {
		color: color-mix(in oklab, var(--petal), white 33%);
	}
	.season-tools {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: .25rem .75rem;
		margin-top: .8rem;
	}
	.season-tools button {
		display: flex;
		align-items: center;
		font-size: .8125rem;
		color: var(--c-ink-2);
		gap: .4rem;
		min-height: 2.25rem;
	}
	.season-tools span {
		width: 2rem;
		border-radius: 2rem;
		background: var(--c-ink-2);
		padding: 3px;
		display: flex;
	}
	.season-tools span::after {
		content: "";
		width: .75rem;
		height: .75rem;
		border-radius: 50%;
		background: var(--c-surface);
		--travel: 0px;
		--stretch: 11%;
		transform: translateX(var(--travel));
	}
	.season-tools [aria-checked="true"] span { background: var(--primary); }
	.season-tools [aria-checked="true"] span::after {
		--travel: calc(1.25rem - 6px);
		--stretch: -11%;
	}
	@media (prefers-reduced-motion: reduce) {
		.season-tools .ambient-switch { display: none; }
	}
	@media (prefers-reduced-motion: no-preference) {
		/* The leading edge gets a head start. A reversal retargets the current shape. */
		.season-picker::before {
			--glide: linear(0, .046, .166, .33, .498, .645, .764, .855, .921, .966, .994, 1.009, 1.014, 1.013, 1.009, 1.005, 1.002, 1);
			transition: left 300ms var(--glide), right 370ms var(--glide);
		}
		.season-picker.forward::before { transition-duration: 370ms, 300ms; }
		.season-tools span::after { transition: transform var(--m-return); }
		.season-tools button:active span::after {
			transform: translateX(calc(var(--travel) + var(--stretch))) scale(1.22, .94);
			transition: transform var(--m-contact);
		}
		.season-picker svg { overflow: visible; }
		.season-picker button:is(:hover,:focus-visible) {
			&[data-choice="spring"] svg path,
			&[data-choice="summer"] svg path {
				transform-origin: 12px 12px;
				animation: bloom 530ms ease-out;
			}
			&[data-choice="summer"] svg circle { animation: sunshine 530ms ease-out; }
			&[data-choice="autumn"] svg { animation: leaf 620ms ease-in-out; }
			&[data-choice="winter"] svg { animation: snowfall 690ms ease-in-out; }
		}
		@keyframes bloom { 22% { scale: .68; } 58% { scale: 1.2; } }
		@keyframes sunshine { 40% { fill-opacity: 1; } }
		@keyframes leaf {
			35% { transform: translate(1px,-3px) rotate(14deg); }
			72% { transform: translate(-2px,1px) rotate(-8deg); }
		}
		@keyframes snowfall {
			42% { transform: translate(2px,6px); opacity: 0; }
			44% { transform: translate(-2px,-6px); opacity: 0; }
		}
	}
	:global(html[lang^="en"]) .season-picker button { padding-inline: .25rem; font-size: .78rem; }
	:global(html[lang^="en"]) .season-picker svg { display: none; }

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
	:global(html[data-appearance="ceramic"]) .c-pill-seg {
		position: relative;
		isolation: isolate;
		flex-grow: 1;
		background: transparent;
		box-shadow: none;
		transition: color 150ms;
	}
	:global(html[data-appearance="ceramic"]) .c-pill-seg::before {
		content: "";
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		pointer-events: none;
		transition: transform var(--m-return);
	}
	:global(html[data-appearance="ceramic"]) .c-pill-seg:is([aria-pressed="true"], :active)::before {
		background: var(--c-surface);
		box-shadow: var(--c-shadow-island);
	}
	:global(html[data-appearance="liquid-glass"]) :is(.c-pill-seg, .swatch):active {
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
	@media (prefers-reduced-motion: no-preference) {
		:global(html[data-appearance="ceramic"]) {
			.c-pill-seg:active::before {
				transform: scale(.97, .92);
				transition: transform var(--m-contact);
			}
			.c-hue-slider:active::-webkit-slider-thumb { transition: transform var(--m-contact); }
			.c-hue-slider:active::-moz-range-thumb { transition: transform var(--m-contact); }
			.swatch::before { transition: transform var(--m-return); }
			.swatch:active::before {
				transform: scale(.92, .84);
				transition: transform var(--m-contact);
			}
			.swatch:has(+ .swatch:active)::before {
				transform: translateX(-2px) scaleX(.93);
				transition: transform var(--m-contact);
			}
			.swatch:active + .swatch::before {
				transform: translateX(2px) scaleX(.93);
				transition: transform var(--m-contact);
			}
		}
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
