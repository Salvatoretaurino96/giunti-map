// TIA-598 / EIA-598 standard fiber & tube color code (also used by Open Fiber / FiberCop cables).
// These are physical cable colors and must stay identical in any theme.
export const TIA598 = [
  { n: 1, name: "Blu", hex: "#1E63D6" },
  { n: 2, name: "Arancio", hex: "#FF8A00" },
  { n: 3, name: "Verde", hex: "#2EA043" },
  { n: 4, name: "Marrone", hex: "#8B5A2B" },
  { n: 5, name: "Grigio", hex: "#8C959F" },
  { n: 6, name: "Bianco", hex: "#FFFFFF" },
  { n: 7, name: "Rosso", hex: "#E53935" },
  { n: 8, name: "Nero", hex: "#000000" },
  { n: 9, name: "Giallo", hex: "#FFEB3B" },
  { n: 10, name: "Viola", hex: "#8E44AD" },
  { n: 11, name: "Rosa", hex: "#FF80AB" },
  { n: 12, name: "Turchese", hex: "#00BCD4" },
];

export function colorFor(n: number) {
  return TIA598[(n - 1) % 12];
}

// Tubes 13-24 repeat the palette with a black tracer stripe.
export function hasStripe(n: number) {
  return n > 12;
}

// Absolute fiber number from tube/fiber (12 fibers per tube).
export function absFiber(tube: number, fiber: number) {
  return (tube - 1) * 12 + fiber;
}

export const WAVELENGTHS = [
  { nm: 1310, coeff: 0.35 },
  { nm: 1490, coeff: 0.28 },
  { nm: 1550, coeff: 0.22 },
];

export const SPLITTERS = [
  { label: "Nessuno", loss: 0 },
  { label: "1:2", loss: 3.7 },
  { label: "1:4", loss: 7.3 },
  { label: "1:8", loss: 10.5 },
  { label: "1:16", loss: 13.7 },
  { label: "1:32", loss: 17.1 },
  { label: "1:64", loss: 20.5 },
];

// Physical cable colors (identical in any theme).
const HEX: Record<string, string> = {
  Rosso: "#E53935", Verde: "#2EA043", Giallo: "#FFEB3B", Marrone: "#8B5A2B", Blu: "#1E63D6", Viola: "#8E44AD",
  Nero: "#000000", Rosa: "#FF80AB", Arancio: "#FF8A00", Turchese: "#00BCD4", Bianco: "#FFFFFF", Grigio: "#8C959F",
};
const seq = (names: string[]) => names.map((name) => ({ name, hex: HEX[name] }));

// ---- Italian operator color codes (support tool: always verify with the network operator specs) ----
export type ColorCodeKey = "fibercop" | "openfiber" | "enel" | "bul" | "tia";
export const COLOR_CODES: Record<ColorCodeKey, { label: string; colors: { name: string; hex: string }[] }> = {
  fibercop: {
    label: "FiberCop / TIM (ST 908)",
    colors: [
      { name: "Rosso", hex: "#E53935" },
      { name: "Verde", hex: "#2EA043" },
      { name: "Giallo", hex: "#FFEB3B" },
      { name: "Marrone", hex: "#8B5A2B" },
      { name: "Blu", hex: "#1E63D6" },
      { name: "Viola", hex: "#8E44AD" },
      { name: "Nero", hex: "#000000" },
      { name: "Rosa", hex: "#FF80AB" },
      { name: "Arancio", hex: "#FF8A00" },
      { name: "Turchese", hex: "#00BCD4" },
      { name: "Bianco", hex: "#FFFFFF" },
      { name: "Grigio", hex: "#8C959F" },
    ],
  },
  openfiber: { label: "Open Fiber (ST 1701)", colors: seq(["Rosso", "Verde", "Giallo", "Marrone", "Blu", "Viola", "Grigio", "Arancio", "Rosa", "Bianco", "Nero", "Turchese"]) },
  enel: { label: "Enel", colors: seq(["Rosso", "Verde", "Giallo", "Marrone", "Blu", "Viola", "Rosa", "Arancio", "Grigio", "Nero", "Turchese", "Bianco"]) },
  bul: { label: "BUL Infratel", colors: seq(["Rosso", "Verde", "Giallo", "Marrone", "Blu", "Viola", "Bianco", "Rosa", "Nero", "Arancio", "Grigio", "Turchese"]) },
  tia: { label: "TIA-598-C", colors: TIA598.map((c) => ({ name: c.name, hex: c.hex })) },
};
export const COLOR_CODE_OPTIONS = (Object.keys(COLOR_CODES) as ColorCodeKey[]).map((k) => ({ key: k, label: COLOR_CODES[k].label }));

export const LIGHT_COLORS = ["Bianco", "Giallo", "Arancio", "Acqua", "Turchese", "Rosa", "Grigio"];

/** Fiber position inside its cable. stripe: 0 liscia, 1 tacchettata, 2 doppio tacchettata. */
export function fiberInfo(code: ColorCodeKey, fiber: number, tubeSize: number) {
  const pal = COLOR_CODES[code].colors;
  const tube = Math.ceil(fiber / tubeSize);
  const inTube = ((fiber - 1) % tubeSize) + 1;
  const color = pal[(inTube - 1) % 12];
  const stripe = Math.floor((inTube - 1) / 12);
  const tubeColor = pal[(tube - 1) % 12];
  const tubeStripe = Math.floor((tube - 1) / 12);
  return { tube, inTube, color, stripe, tubeColor, tubeStripe };
}

export function stripeLabel(n: number) {
  return n === 0 ? "" : n === 1 ? " tacchettata" : " doppio tacchettata";
}

/** Tubes of 12 up to 72-fiber cables, 24 from 96, 36 for 288/432. */
export function tubeSizeFor(capacity: number) {
  return capacity <= 72 ? 12 : capacity >= 288 ? 36 : 24;
}

export const CABLE_CAPACITIES = [12, 24, 48, 72, 96, 120, 144, 192, 288, 432];

// ---- Code 128 (B for text, C for even-length digit strings) ----
const C128 = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];

/** Returns alternating bar/space module widths (starting with a bar), or null if text has unsupported chars. */
export function code128(text: string): number[] | null {
  if (!text) return null;
  let values: number[];
  if (/^\d+$/.test(text) && text.length % 2 === 0 && text.length >= 4) {
    values = [105];
    for (let i = 0; i < text.length; i += 2) values.push(parseInt(text.slice(i, i + 2), 10));
  } else {
    if (![...text].every((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) <= 126)) return null;
    values = [104, ...[...text].map((ch) => ch.charCodeAt(0) - 32)];
  }
  const check = values.reduce((acc, v, i) => acc + v * (i === 0 ? 1 : i), 0) % 103;
  values.push(check, 106);
  return values.flatMap((v) => [...C128[v]].map(Number));
}
