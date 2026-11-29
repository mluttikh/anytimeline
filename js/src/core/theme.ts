// The plot's theme from Python (Timeline.theme): its colors and font, set on the plot as the
// CSS variables widget.css defines (--atl-bg, --atl-text, ...). A theme has a light and a
// dark set; "auto" takes the one the host shows (its own CSS, read with the theme's colors
// taken off), "light" and "dark" keep one. Windows' high contrast still wins: its rules are
// !important, which inline values are not.

import { isDark } from "./export";

/** A theme as Python sends it (themes.Theme.to_spec). */
export interface ThemeSpec {
  scheme: "auto" | "light" | "dark";
  light: Record<string, string>;
  dark: Record<string, string>;
  font: string;
  /** The tallest a bar gets in px; null: from the text size. */
  bar_height?: number | null;
  /** The bars' corner radius in px. */
  radius?: number;
}

/** The colors of a set, as widget.css names them. */
export const THEME_TOKENS = ["bg", "text", "muted", "grid", "band", "select", "accent", "over", "border"] as const;

const HEX = /^#[0-9a-f]{6}$/i;

/** Whether a value from Python is a theme to apply. */
export function isThemeSpec(value: unknown): value is ThemeSpec {
  const v = value as ThemeSpec | null;
  return !!v && typeof v === "object" && !!v.light && !!v.dark && typeof v.scheme === "string";
}

/** Set the theme's colors and font on `root` (null: the stylesheet's, as before themes);
 * returns whether its dark set was taken. */
export function applyTheme(root: HTMLElement, spec: ThemeSpec | null): boolean {
  for (const k of THEME_TOKENS) root.style.removeProperty(`--atl-${k}`);
  root.style.removeProperty("--atl-panel");
  root.style.removeProperty("--atl-font");
  if (!spec) return false;
  // the host's light or dark: the stylesheet's background, without the theme's
  const dark = spec.scheme === "dark" || (spec.scheme === "auto" && isDark(getComputedStyle(root).getPropertyValue("--atl-bg").trim() || "#ffffff"));
  const set = dark ? spec.dark : spec.light;
  for (const k of THEME_TOKENS) {
    const v = set[k];
    if (typeof v === "string" && HEX.test(v)) root.style.setProperty(`--atl-${k}`, v);
  }
  if (typeof set.bg === "string" && HEX.test(set.bg)) root.style.setProperty("--atl-panel", panelOf(set.bg));
  if (typeof spec.font === "string" && spec.font && !/[;{}<>]/.test(spec.font)) root.style.setProperty("--atl-font", spec.font);
  return dark;
}

/** The background of panels (the legend's band, the summary): the background at 90%. */
export function panelOf(bg: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, 0.9)`;
}

/** A size from Python within [lo, hi], or undefined. */
export function sizeOf(value: unknown, lo: number, hi: number): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(lo, Math.min(hi, value)) : undefined;
}
