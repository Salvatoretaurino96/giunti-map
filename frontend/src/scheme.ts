import { COLOR_CODES, ColorCodeKey, fiberInfo, tubeSizeFor } from "@/src/fiber";

export type Cable = { name: string; capacity: number; from_cable?: number | null; from_fiber?: number | null; to_fiber?: number | null; count?: number | null };
export type SpliceRow = { outIdx: number; nTube: number; nFiber: number; nColor: string; nHex: string; nStripe: number; pTube: number; pFiber: number; pColor: string; pHex: string; pStripe: number; nGlobal: number; pGlobal: number; inIdx: number };

export function buildRows(code: ColorCodeKey, cin: Cable[], cout: Cable[]) {
  const rows: SpliceRow[] = [];
  const used = new Map<string, number>(); // "in:fiber" -> times used
  cout.forEach((c, outIdx) => {
    const inIdx = c.from_cable ?? 0;
    const src = cin[inIdx];
    if (!src || !c.from_fiber || !c.count) return;
    const to = c.to_fiber ?? 1;
    for (let j = 0; j < c.count; j++) {
      const nf = c.from_fiber + j;
      const pf = to + j;
      if (nf > src.capacity || pf > c.capacity) break;
      const a = fiberInfo(code, nf, tubeSizeFor(src.capacity));
      const b = fiberInfo(code, pf, tubeSizeFor(c.capacity));
      const k = `${inIdx}:${nf}`;
      used.set(k, (used.get(k) ?? 0) + 1);
      rows.push({
        outIdx, inIdx, nGlobal: nf, pGlobal: pf,
        nTube: a.tube, nFiber: a.inTube, nColor: a.color.name, nHex: a.color.hex, nStripe: a.stripe,
        pTube: b.tube, pFiber: b.inTube, pColor: b.color.name, pHex: b.color.hex, pStripe: b.stripe,
      });
    }
  });
  const conflicts = Array.from(used.entries()).filter(([, n]) => n > 1).map(([k]) => k);
  return { rows, used, conflicts };
}

const st = (n: number) => (n === 1 ? " T" : n === 2 ? " TT" : "");

export function schemeText(name: string, code: ColorCodeKey, cin: Cable[], cout: Cable[], rows: SpliceRow[]) {
  const lines = ["SCHEMA DI GIUNZIONE", ...(name && name !== "Senza nome" ? [`PD / PFS: ${name}`] : []), `Rete: ${COLOR_CODES[code].label.replace(/ \((ST [^)]+)\)/, " – $1")}`];
  cin.forEach((c, i) => lines.push(`N- ${i + 1}: ${c.name || `Cavo ${i + 1}`} (${c.capacity} fo)`));
  lines.push("");
  cout.forEach((c, i) => {
    const r = rows.filter((x) => x.outIdx === i);
    if (!r.length) return;
    const src = cin[c.from_cable ?? 0];
    lines.push(`== ${src?.name || "N-"} -> ${c.name || `Cavo N+ ${i + 1}`} (${c.capacity} fo) ==`);
    r.forEach((x) => lines.push(`T${x.nTube} F${x.nFiber} ${x.nColor.toUpperCase()}${st(x.nStripe)}  <->  ${x.pColor.toUpperCase()}${st(x.pStripe)} F${x.pFiber} T${x.pTube}`));
    lines.push("");
  });
  return lines.join("\n");
}

export function schemeHtml(name: string, code: ColorCodeKey, cin: Cable[], cout: Cable[], rows: SpliceRow[]) {
  const sw = (hex: string, stripe: number) =>
    `<span style="display:inline-block;width:14px;height:14px;border-radius:7px;border:1px solid #555;background:${hex};vertical-align:middle;position:relative">${stripe ? '<span style="position:absolute;left:5px;top:0;width:2px;height:14px;background:#000"></span>' : ""}</span>`;
  const sections = cout
    .map((c, i) => {
      const r = rows.filter((x) => x.outIdx === i);
      if (!r.length) return "";
      const src = cin[c.from_cable ?? 0];
      return `<h3>${src?.name || "N−"} (${src?.capacity} fo) → ${c.name || `N+ ${i + 1}`} (${c.capacity} fo)</h3>
      <table><tr><th>TUB</th><th>FO</th><th>N−</th><th></th><th>N+</th><th>FO</th><th>TUB</th></tr>
      ${r.map((x) => `<tr><td>${x.nTube}</td><td>${x.nFiber}</td><td>${sw(x.nHex, x.nStripe)} ${x.nColor.toUpperCase()}${st(x.nStripe)}</td><td>⇄</td><td>${sw(x.pHex, x.pStripe)} ${x.pColor.toUpperCase()}${st(x.pStripe)}</td><td>${x.pFiber}</td><td>${x.pTube}</td></tr>`).join("")}
      </table>`;
    })
    .join("");
  return `<html><head><meta charset="utf-8"><style>
  body{font-family:Helvetica,Arial,sans-serif;color:#111;padding:24px}h1{color:#D32F2F;margin:0}h3{margin:18px 0 6px}
  table{border-collapse:collapse;width:100%;font-size:12px}th{background:#101010;color:#fff;padding:6px}td{border-bottom:1px solid #ddd;padding:5px;text-align:center}
  .meta{color:#555;font-size:12px;margin-bottom:12px}</style></head><body>
  <h1>COGEPA · Schema di giunzione</h1><div class="meta">${name} · Rete: ${COLOR_CODES[code].label} · ${rows.length} giunzioni · ${new Date().toLocaleDateString("it-IT")}</div>
  ${sections}<p class="meta">T = tacchettata · TT = doppio tacchettata. Strumento di supporto: verificare con le specifiche del gestore.</p></body></html>`;
}
