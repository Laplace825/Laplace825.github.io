import { pathsEqual, url } from "./url-utils";

type TransitionMode =
	| "welcome-to-blog"
	| "blog-to-welcome"
	| "card-to-post"
	| "archive-to-post"
	| "post-to-card"
	| "default";

interface SwupVisitLike {
	from: { url: string };
	to: { url: string; hash?: string };
	containers: string[];
	animation: { animate: boolean; native?: boolean; wait: boolean };
	scroll: { reset: boolean; target?: string | false };
}

interface SwupLike {
	hooks: {
		on: (hook: string, handler: (visit: SwupVisitLike) => void) => void;
	};
}

const VT_CLASSES: readonly string[] = [
	"vt-active",
	"vt-welcome-to-blog",
	"vt-blog-to-welcome",
	"vt-card-to-post",
	"vt-archive-to-post",
	"vt-post-to-card",
	"vt-default",
];

const scrollMemory = new Map<string, number>();

function normalizePathname(rawUrl: string): string {
	try {
		const parsed = new URL(rawUrl, window.location.origin);
		const trimmed = parsed.pathname.replace(/\/+$/, "");
		return trimmed === "" ? "/" : trimmed.toLowerCase();
	} catch {
		const trimmed = rawUrl.split(/[?#]/)[0].replace(/\/+$/, "");
		return trimmed === "" ? "/" : trimmed.toLowerCase();
	}
}

function isWelcomePath(rawUrl: string): boolean {
	return pathsEqual(normalizePathname(rawUrl), url("/"));
}

function getPostsBasePrefix(): string {
	return normalizePathname(url("/posts"));
}

function isPostsListPath(rawUrl: string): boolean {
	const path = normalizePathname(rawUrl);
	const prefix = getPostsBasePrefix();
	if (path === prefix) return true;
	if (!path.startsWith(`${prefix}/`)) return false;
	const rest = path.slice(prefix.length + 1);
	return /^\d+$/.test(rest);
}

function extractPostSlug(rawUrl: string): string | null {
	const path = normalizePathname(rawUrl);
	const prefix = getPostsBasePrefix();
	if (!path.startsWith(`${prefix}/`)) return null;
	const rest = path.slice(prefix.length + 1);
	if (!rest || /^\d+$/.test(rest)) return null;
	try {
		return decodeURIComponent(rest).toLowerCase();
	} catch {
		return rest.toLowerCase();
	}
}

function prefersReducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isVisibleBox(el: HTMLElement | null): el is HTMLElement {
	if (!el) return false;
	const rect = el.getBoundingClientRect();
	return rect.width > 0 && rect.height > 0;
}

function escapeAttrValue(value: string): string {
	if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
		return CSS.escape(value);
	}
	return value.replace(/["\\]/g, "\\$&");
}

function queryPostEl(attr: string, slug: string): HTMLElement | null {
	return document.querySelector<HTMLElement>(
		`[${attr}="${escapeAttrValue(slug)}"]`,
	);
}

export function setupSharedElementTransitions(): void {
	const swup = (window as unknown as { swup?: SwupLike }).swup;
	if (!swup?.hooks) return;
	if (document.documentElement.dataset.sharedVtBound === "1") return;
	document.documentElement.dataset.sharedVtBound = "1";

	const supportsVT = typeof document.startViewTransition === "function";

	let activeMode: TransitionMode = "default";
	let activeSlug: string | null = null;
	let hasSharedCover = false;
	const taggedElements = new Set<HTMLElement>();

	function clearTags() {
		for (const el of taggedElements) {
			el.style.removeProperty("view-transition-name");
		}
		taggedElements.clear();
	}

	function setHtmlMode(mode: TransitionMode | null) {
		const root = document.documentElement;
		for (const cls of VT_CLASSES) {
			root.classList.remove(cls);
		}
		if (mode) {
			root.classList.add("vt-active", `vt-${mode}`);
		}
	}

	function applyTags(pairs: Array<[HTMLElement | null, string]>) {
		// Measure the whole batch before assigning names, which invalidate styles.
		const visible = pairs.filter(
			(pair): pair is [HTMLElement, string] => isVisibleBox(pair[0]),
		);
		for (const [el, name] of visible) {
			el.style.viewTransitionName = name;
			taggedElements.add(el);
		}
	}

	function stripOnloadAnimations() {
		// Remove .onload-animation from newly swapped DOM so elements never
		// re-trigger fade-in-up (translateY(2rem) -> 0) when vt-active is removed at visit:end.
		const els = document.querySelectorAll<HTMLElement>(".onload-animation");
		for (const el of els) {
			el.classList.remove("onload-animation");
		}
	}

	function cleanupAll() {
		clearTags();
		setHtmlMode(null);
		activeMode = "default";
		activeSlug = null;
		hasSharedCover = false;
	}

	function getProfilePairs(): Array<[HTMLElement | null, string]> {
		return [
			[document.querySelector<HTMLElement>('[data-vt="profile-card"]'), "vt-profile-card"],
			[document.querySelector<HTMLElement>('[data-vt="profile-avatar"]'), "vt-profile-avatar"],
			[document.querySelector<HTMLElement>('[data-vt="profile-name"]'), "vt-profile-name"],
			[document.querySelector<HTMLElement>('[data-vt="profile-bio"]'), "vt-profile-bio"],
			[document.querySelector<HTMLElement>('[data-vt="profile-links"]'), "vt-profile-links"],
		];
	}

	function getPostPairs(slug: string, includeCover: boolean): Array<[HTMLElement | null, string]> {
		const pairs: Array<[HTMLElement | null, string]> = [
			[queryPostEl("data-post-title", slug), "vt-post-title"],
			[queryPostEl("data-post-meta", slug), "vt-post-meta"],
		];
		if (includeCover) {
			pairs.push([queryPostEl("data-post-cover", slug), "vt-post-cover"]);
		}
		return pairs;
	}

	// Animate browser Back/Forward navigations so returning from a Post or Home
	// triggers the reverse shared-element morph too.
	swup.hooks.on("history:popstate", (visit) => {
		if (supportsVT && !prefersReducedMotion()) {
			visit.animation.animate = true;
		}
	});

	swup.hooks.on("visit:start", (visit) => {
		cleanupAll();
		const fromIsWelcome = isWelcomePath(visit.from.url);
		const toIsWelcome = isWelcomePath(visit.to.url);

		// Always swap the full layout shell when crossing between Welcome (/) and Blog pages
		// while keeping #bg-effect (WebGL planet & starfield) mounted outside #swup-shell.
		if (fromIsWelcome !== toIsWelcome) {
			visit.containers = ["#swup-shell"];
		}

		// Don't freeze the old snapshot while Swup is still fetching the page.
		if (supportsVT && visit.animation.native) visit.animation.wait = true;
	});

	swup.hooks.on("animation:out:start", (visit) => {
		if (!supportsVT || !visit.animation.native || prefersReducedMotion()) return;
		const fromPath = normalizePathname(visit.from.url);
		const toPath = normalizePathname(visit.to.url);
		const fromIsWelcome = isWelcomePath(fromPath);
		const toIsWelcome = isWelcomePath(toPath);
		const fromSlug = extractPostSlug(fromPath);
		const toSlug = extractPostSlug(toPath);

		if (fromIsWelcome && !toIsWelcome) {
			activeMode = "welcome-to-blog";
			activeSlug = null;
			visit.scroll.reset = false;
			setHtmlMode(activeMode);
			applyTags([
				...getProfilePairs(),
				[document.querySelector<HTMLElement>('[data-vt="welcome-title"]'), "vt-welcome-title"],
				[document.querySelector<HTMLElement>('[data-vt="welcome-btn"]'), "vt-welcome-btn"],
			]);
			return;
		}

		if (!fromIsWelcome && toIsWelcome) {
			activeMode = "blog-to-welcome";
			activeSlug = null;
			visit.scroll.reset = false;
			setHtmlMode(activeMode);
			applyTags([
				...getProfilePairs(),
				[document.querySelector<HTMLElement>('[data-vt="navbar"]'), "vt-navbar"],
				[document.querySelector<HTMLElement>('[data-vt="sidebar-widgets"]'), "vt-sidebar-widgets"],
				[document.getElementById("swup-container"), "vt-feed"],
			]);
			return;
		}

		if (toSlug && !fromSlug) {
			scrollMemory.set(fromPath, window.scrollY);
			const card = queryPostEl("data-post-card", toSlug);
			if (isVisibleBox(card)) {
				activeMode = "card-to-post";
				activeSlug = toSlug;
				hasSharedCover = isVisibleBox(queryPostEl("data-post-cover", toSlug));
				visit.scroll.reset = false;
				setHtmlMode(activeMode);
				applyTags(getPostPairs(toSlug, hasSharedCover));
				return;
			}
			const archiveTitle = queryPostEl("data-post-title", toSlug);
			if (isVisibleBox(archiveTitle)) {
				activeMode = "archive-to-post";
				activeSlug = toSlug;
				visit.scroll.reset = false;
				setHtmlMode(activeMode);
				applyTags([
					[archiveTitle, "vt-post-title"],
					[document.getElementById("swup-container"), "vt-main"],
				]);
				return;
			}
		}

		if (fromSlug && isPostsListPath(toPath)) {
			const postContainer = queryPostEl("data-post-card", fromSlug);
			if (isVisibleBox(postContainer)) {
				activeMode = "post-to-card";
				activeSlug = fromSlug;
				hasSharedCover = isVisibleBox(queryPostEl("data-post-cover", fromSlug));
				visit.scroll.reset = false;
				setHtmlMode(activeMode);
				applyTags(getPostPairs(fromSlug, hasSharedCover));
				return;
			}
		}

		activeMode = "default";
		activeSlug = null;
		if (!visit.to.hash) {
			visit.scroll.reset = false;
		}
		setHtmlMode(activeMode);
		applyTags([[document.getElementById("swup-container"), "vt-main"]]);
	});

	// Runs AFTER Swup replaces the DOM, STILL INSIDE document.startViewTransition(),
	// right before the browser captures the NEW snapshot.
	swup.hooks.on("content:replace", (visit) => {
		if (!document.documentElement.classList.contains("vt-active")) return;

		clearTags();
		stripOnloadAnimations();

		if (activeMode === "welcome-to-blog") {
			window.scrollTo({ top: 0, behavior: "instant" });
			applyTags([
				...getProfilePairs(),
				[document.querySelector<HTMLElement>('[data-vt="navbar"]'), "vt-navbar"],
				[document.querySelector<HTMLElement>('[data-vt="sidebar-widgets"]'), "vt-sidebar-widgets"],
				[document.getElementById("swup-container"), "vt-feed"],
			]);
			return;
		}

		if (activeMode === "blog-to-welcome") {
			window.scrollTo({ top: 0, behavior: "instant" });
			applyTags([
				...getProfilePairs(),
				[document.querySelector<HTMLElement>('[data-vt="welcome-title"]'), "vt-welcome-title"],
				[document.querySelector<HTMLElement>('[data-vt="welcome-btn"]'), "vt-welcome-btn"],
			]);
			return;
		}

		if (activeMode === "card-to-post" && activeSlug) {
			window.scrollTo({ top: 0, behavior: "instant" });
			const targetCard = queryPostEl("data-post-card", activeSlug);
			if (isVisibleBox(targetCard)) {
				const targetHasCover =
					hasSharedCover && isVisibleBox(queryPostEl("data-post-cover", activeSlug));
				applyTags(getPostPairs(activeSlug, targetHasCover));
			} else {
				setHtmlMode("default");
				applyTags([[document.getElementById("swup-container"), "vt-main"]]);
			}
			return;
		}

		if (activeMode === "archive-to-post" && activeSlug) {
			window.scrollTo({ top: 0, behavior: "instant" });
			applyTags([
				[queryPostEl("data-post-title", activeSlug), "vt-post-title"],
				[document.getElementById("swup-container"), "vt-main"],
			]);
			return;
		}

		if (activeMode === "post-to-card" && activeSlug) {
			const toPath = normalizePathname(visit.to.url);
			const savedY = scrollMemory.get(toPath);
			if (savedY !== undefined) {
				window.scrollTo({ top: savedY, behavior: "instant" });
			}

			const targetCard = queryPostEl("data-post-card", activeSlug);
			if (isVisibleBox(targetCard)) {
				const rect = targetCard.getBoundingClientRect();
				const inComfortZone =
					rect.top >= 48 && rect.bottom <= window.innerHeight - 24;
				if (!inComfortZone) {
					const centeredTop = Math.max(
						0,
						window.scrollY + rect.top - (window.innerHeight - rect.height) * 0.42,
					);
					window.scrollTo({ top: centeredTop, behavior: "instant" });
				}
				const targetHasCover =
					hasSharedCover && isVisibleBox(queryPostEl("data-post-cover", activeSlug));
				applyTags(getPostPairs(activeSlug, targetHasCover));
			} else {
				window.scrollTo({ top: 0, behavior: "instant" });
				setHtmlMode("default");
				applyTags([[document.getElementById("swup-container"), "vt-main"]]);
			}
			return;
		}

		if (!visit.to.hash) {
			window.scrollTo({ top: 0, behavior: "instant" });
		}
		applyTags([[document.getElementById("swup-container"), "vt-main"]]);
	});

	swup.hooks.on("visit:end", cleanupAll);
	swup.hooks.on("visit:abort", cleanupAll);
}
