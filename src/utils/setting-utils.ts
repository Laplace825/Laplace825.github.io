import {
	AUTO_MODE,
	DARK_MODE,
	DEFAULT_THEME,
	LIGHT_MODE,
} from "@constants/constants.ts";
import { seasonHues, type Season } from "./seasons";
import { siteConfig } from "@/config";
import type { Appearance, LIGHT_DARK_MODE } from "@/types/config";

export function getAppearance(): Appearance {
	return document.documentElement.dataset.appearance === "ceramic"
		? "ceramic"
		: "liquid-glass";
}

export function setAppearance(appearance: Appearance): void {
	document.documentElement.dataset.appearance = appearance;
	localStorage.setItem("appearance", appearance);
	// A new Ceramic selection must not migrate Glass's hue on the next load.
	if (appearance === "ceramic" && !localStorage.getItem("ceramic-season")) {
		localStorage.setItem("ceramic-season", "auto");
	}
	const stored = localStorage.getItem(hueKey());
	const hue = Number(stored ?? getDefaultHue());
	const valid = !siteConfig.themeColor.fixed && hue >= 0 && hue <= 360;
	document.documentElement.style.setProperty(
		"--hue",
		String(valid ? hue : getDefaultHue()),
	);
}

// Ceramic UI Kit divides the hue circle into 256 unique positions.
// Keep --hue and the existing storage key in degrees for the space scene.
export function indexToHue(index: number): number {
	return Number(((index / 256) * 360).toFixed(1));
}

export function hueToIndex(hue: number): number {
	return Math.round((hue / 360) * 256) % 256;
}

function hueKey() {
	return getAppearance() === "ceramic" ? "ceramic-hue" : "hue";
}

export function getSeason(): Season {
	return document.documentElement.dataset.season as Season;
}

export function setSeason(value: Season | "auto") {
	const root = document.documentElement;
	const previous = getSeason();
	root.dataset.seasonMode = value === "auto" ? "auto" : "manual";
	root.dataset.season = value === "auto" ? root.dataset.calendarSeason : value;
	localStorage.setItem("ceramic-season", value);
	// Pinning the current season keeps the reader's custom color.
	if (value === "auto" || previous !== getSeason()) setHue(getDefaultHue());
}

export function getDefaultHue(): number {
	if (getAppearance() === "ceramic" && !siteConfig.themeColor.fixed) {
		return seasonHues[getSeason()];
	}
	const fallback = "250";
	const configCarrier = document.getElementById("config-carrier");
	return Number(configCarrier?.dataset.hue || fallback);
}

export function getHue(): number {
	return Number(
		document.documentElement.style.getPropertyValue("--hue") || getDefaultHue(),
	);
}

export function setHue(hue: number): void {
	document.documentElement.style.setProperty("--hue", String(hue));
	if (hue === getDefaultHue()) localStorage.removeItem(hueKey());
	else localStorage.setItem(hueKey(), String(hue));
}

export function applyThemeToDocument(theme: LIGHT_DARK_MODE) {
	switch (theme) {
		case LIGHT_MODE:
			document.documentElement.classList.remove("dark");
			break;
		case DARK_MODE:
			document.documentElement.classList.add("dark");
			break;
		case AUTO_MODE:
			if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
				document.documentElement.classList.add("dark");
			} else {
				document.documentElement.classList.remove("dark");
			}
			break;
	}
}

export function setTheme(theme: LIGHT_DARK_MODE): void {
	localStorage.setItem("theme", theme);
	applyThemeToDocument(theme);
}

export function getStoredTheme(): LIGHT_DARK_MODE {
	return (localStorage.getItem("theme") as LIGHT_DARK_MODE) || DEFAULT_THEME;
}
