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
  { n: 12, name: "Acqua", hex: "#00BCD4" },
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
