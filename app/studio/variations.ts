import type { Project } from "./projects";

export type Parameters = Project["params"];
export const MAX_VARIATIONS = 6;
export const ranges = {
  hue: [0, 360],
  density: [12, 120],
  speed: [0, 100],
} as const;

export function sameSettings(a: Parameters, b: Parameters) {
  return a.hue === b.hue && a.density === b.density && a.speed === b.speed;
}

export function readSettings(value: unknown): Parameters | null {
  if (!value || typeof value !== "object") return null;
  const { hue, density, speed } = value as Parameters;
  if (![hue, density, speed].every(Number.isFinite)) return null;
  const clamp = (n: number, [min, max]: readonly number[]) =>
    Math.max(min, Math.min(max, n));
  return {
    hue: clamp(hue, ranges.hue),
    density: clamp(density, ranges.density),
    speed: clamp(speed, ranges.speed),
  };
}

export function readVariations(value: unknown): Parameters[] {
  if (!Array.isArray(value)) return [];
  const result: Parameters[] = [];
  for (const item of value) {
    const settings = readSettings(item);
    if (settings && !result.some((prev) => sameSettings(prev, settings)))
      result.push(settings);
    if (result.length === MAX_VARIATIONS) break;
  }
  return result;
}

export function shuffleSettings(
  current: Parameters,
  motion: boolean,
): Parameters {
  return {
    // Leave at least 30 degrees between successive palettes.
    hue: (current.hue + 30 + Math.floor(Math.random() * 301)) % 360,
    density: 12 + Math.floor(Math.random() * 109),
    speed: motion ? 5 + Math.floor(Math.random() * 96) : current.speed,
  };
}
