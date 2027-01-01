// Keep this table serializable for the pre-paint script in Layout.
export const seasonHues = {
	spring: 293.9,
	summer: 174.4,
	autumn: 46.4,
	winter: 250,
} as const;

export type Season = keyof typeof seasonHues;
export const seasons = Object.keys(seasonHues) as Season[];
