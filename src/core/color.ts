/** Small color helpers shared by Options (color field) and board tools. */

type Rgb = [number, number, number];

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** `#abc` / `abc` / `#AABBCC` → `#aabbcc`, or null if not a hex color. */
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = HEX_RE.exec(value.trim());
  if (!match?.[1]) return null;
  let hex = match[1].toLowerCase();
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return `#${hex}`;
}

function toRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG relative luminance (0 = black, 1 = white) of a hex color. */
export function luminance(hex: string): number {
  return relativeLuminance(toRgb(normalizeHex(hex) ?? '#000000'));
}

/** WCAG contrast ratio between two hex colors (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** WCAG contrast ratio of a color against white. */
export function contrastWithWhite(hex: string): number {
  return 1.05 / (relativeLuminance(toRgb(hex)) + 0.05);
}

/**
 * Darker variant of `hex` that keeps white text readable (WCAG AA, 4.5:1).
 * Always at least slightly darker than the input, so very light picks
 * (yellow, pastel…) still give a usable header / button color.
 */
export function accentStrong(hex: string): string {
  const rgb = toRgb(hex);
  for (let shade = 0.12; shade <= 0.85; shade += 0.04) {
    const candidate = toHex(
      rgb.map((c) => Math.round(c * (1 - shade))) as Rgb,
    );
    if (contrastWithWhite(candidate) >= 4.5) return candidate;
  }
  return toHex(rgb.map((c) => Math.round(c * 0.15)) as Rgb);
}
