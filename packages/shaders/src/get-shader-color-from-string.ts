/**  Convert color string from HSL, RGB, or hex to 0-to-1-range-RGBA array */
export function getShaderColorFromString(
  colorString: string | [number, number, number] | [number, number, number, number] | undefined
): [number, number, number, number] {
  // If the color string is already an array of 3 or 4 numbers, return it (with alpha=1 if needed)
  if (Array.isArray(colorString)) {
    if (colorString.length === 4) return colorString as [number, number, number, number];
    if (colorString.length === 3) return [...colorString, 1];
    return fallbackColor;
  }

  // If the color string is not a string, return the fallback
  if (typeof colorString !== 'string') {
    return fallbackColor;
  }

  let r: number,
    g: number,
    b: number,
    a = 1;
  const lc = colorString.toLowerCase();
  if (colorString.startsWith('#')) {
    [r, g, b, a] = hexToRgba(colorString);
  } else if (lc.startsWith('rgb')) {
    const rgba = parseRgba(colorString);
    if (rgba === null) {
      console.warn('Invalid rgb/rgba color string', colorString);
      return fallbackColor;
    }
    [r, g, b, a] = rgba;
  } else if (lc.startsWith('hsl')) {
    const hsla = parseHsla(colorString);
    if (hsla === null) {
      console.warn('Invalid hsl/hsla color string', colorString);
      return fallbackColor;
    }
    [r, g, b, a] = hslaToRgba(hsla);
  } else {
    console.error('Unsupported color format', colorString);
    return fallbackColor;
  }

  return [clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1), clamp(a, 0, 1)];
}

/** Convert hex to RGBA (0 to 1 range) */
function hexToRgba(hex: string): [number, number, number, number] {
  // Remove # if present
  hex = hex.replace(/^#/, '');

  // Expand shorthand hex (3-letter #rgb or 4-letter #rgba) by doubling each digit
  if (hex.length === 3 || hex.length === 4) {
    hex = hex
      .split('')
      .map((char) => char + char)
      .join('');
  }
  // Expand six-letter hex to eight-letter (add full opacity if no alpha)
  if (hex.length === 6) {
    hex = hex + 'ff';
  }

  // Bail out on malformed hex (wrong length or non-hex characters) so callers
  // get the fallback color instead of NaN channels leaking into the shader.
  if (!/^[0-9a-f]{8}$/i.test(hex)) {
    console.warn('Invalid hex color');
    return fallbackColor;
  }

  // Parse the components
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const a = parseInt(hex.slice(6, 8), 16) / 255;

  return [r, g, b, a];
}

// A CSS number: optional sign, digits with an optional fraction, or a bare fraction like .5
const num = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)';
const alphaComma = `(?:\\s*,\\s*(${num})(%?))?`;
const alphaSlash = `(?:\\s*/\\s*(${num})(%?))?`;

// Legacy rgb: rgba?(N, N, N [, A]) -- commas between all channels, no mixed separators
const rgbaLegacy = new RegExp(
  `^rgba?\\s*\\(\\s*(${num})\\s*,\\s*(${num})\\s*,\\s*(${num})${alphaComma}\\s*\\)$`, 'i'
);
// Modern rgb: rgb(N[%] N[%] N[%] [/ A]) -- spaces between channels, percent channels allowed
const rgbaModern = new RegExp(
  `^rgba?\\s*\\(\\s*(${num})(%?)\\s+(${num})(%?)\\s+(${num})(%?)${alphaSlash}\\s*\\)$`, 'i'
);
// Legacy hsl: hsla?(H[unit], N%, N% [, A]) -- commas between all channels
const hslaLegacy = new RegExp(
  `^hsla?\\s*\\(\\s*(${num})(deg|rad|turn|grad)?\\s*,\\s*(${num})%\\s*,\\s*(${num})%${alphaComma}\\s*\\)$`, 'i'
);
// Modern hsl: hsl(H[unit] N[%] N[%] [/ A]) -- spaces, percent optional on s/l, hue units supported
const hslaModern = new RegExp(
  `^hsla?\\s*\\(\\s*(${num})(deg|rad|turn|grad)?\\s+(${num})(%?)\\s+(${num})(%?)${alphaSlash}\\s*\\)$`, 'i'
);

function parseAlpha(value: string | undefined, percent: string | undefined): number {
  if (value === undefined) return 1;
  return percent ? parseFloat(value) / 100 : parseFloat(value);
}

function parseHue(value: string, unit: string | undefined): number {
  const v = parseFloat(value);
  switch (unit?.toLowerCase()) {
    case 'rad': return v * (180 / Math.PI);
    case 'turn': return v * 360;
    case 'grad': return v * 0.9;
    default: return v;
  }
}

/** Parse RGBA string to RGBA (0 to 1 range), or null if unparseable */
function parseRgba(rgba: string): [number, number, number, number] | null {
  // Legacy: rgb(255, 0, 0), rgba(255, 0, 0, 0.5)
  let match = rgba.match(rgbaLegacy);
  if (match) {
    return [
      parseFloat(match[1]) / 255,
      parseFloat(match[2]) / 255,
      parseFloat(match[3]) / 255,
      parseAlpha(match[4], match[5]),
    ];
  }
  // Modern: rgb(255 0 0), rgb(255 0 0 / 0.5), rgb(100% 40% 0%)
  match = rgba.match(rgbaModern);
  if (match) {
    return [
      match[2] ? parseFloat(match[1]) / 100 : parseFloat(match[1]) / 255,
      match[4] ? parseFloat(match[3]) / 100 : parseFloat(match[3]) / 255,
      match[6] ? parseFloat(match[5]) / 100 : parseFloat(match[5]) / 255,
      parseAlpha(match[7], match[8]),
    ];
  }
  return null;
}

/** Parse HSLA string to [h, s, l, a], or null if unparseable */
function parseHsla(hsla: string): [number, number, number, number] | null {
  // Legacy: hsl(210, 50%, 50%), hsla(210.5, 50%, 50%, 0.5)
  let match = hsla.match(hslaLegacy);
  if (match) {
    const hue = parseHue(match[1], match[2]);
    const h = ((hue % 360) + 360) % 360;
    return [h, parseFloat(match[3]), parseFloat(match[4]), parseAlpha(match[5], match[6])];
  }
  // Modern: hsl(210deg 50% 50% / 50%), hsl(200 80% 50%), hsl(200 80 50)
  match = hsla.match(hslaModern);
  if (match) {
    const hue = parseHue(match[1], match[2]);
    const h = ((hue % 360) + 360) % 360;
    return [h, parseFloat(match[3]), parseFloat(match[5]), parseAlpha(match[7], match[8])];
  }
  return null;
}

/** Convert HSLA to RGBA (0 to 1 range) */
function hslaToRgba(hsla: [number, number, number, number]): [number, number, number, number] {
  const [h, s, l, a] = hsla;
  const hDecimal = h / 360;
  const sDecimal = s / 100;
  const lDecimal = l / 100;
  let r, g, b;

  if (s === 0) {
    r = g = b = lDecimal; // achromatic
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };

    const q = lDecimal < 0.5 ? lDecimal * (1 + sDecimal) : lDecimal + sDecimal - lDecimal * sDecimal;
    const p = 2 * lDecimal - q;
    r = hue2rgb(p, q, hDecimal + 1 / 3);
    g = hue2rgb(p, q, hDecimal);
    b = hue2rgb(p, q, hDecimal - 1 / 3);
  }

  return [r, g, b, a];
}

export const clamp = (n: number, min: number, max: number): number => Math.min(Math.max(n, min), max);

const fallbackColor = [0.5, 0.5, 0.5, 1] as [number, number, number, number];
