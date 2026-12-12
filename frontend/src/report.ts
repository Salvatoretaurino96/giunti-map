import { Cabinet, formatDate, Intervention, KINDS, TYPE_LABEL } from "@/src/api";
import { COLOR_CODES, ColorCodeKey } from "@/src/fiber";
import { RibFolder } from "@/src/queries";
import { buildRows, Cable } from "@/src/scheme";

export type SavedScheme = { id: string; name: string; color_code: string; cabinet_id?: string | null; cables_in: Cable[]; cables_out: Cable[] };

export type ReportInput = {
  cab: Cabinet;
  client: string;
  work: string;
  technician: string;
  code: ColorCodeKey;
  intervention?: Intervention | null;
  scheme?: SavedScheme | null;
  ribs: RibFolder[];
  photos: string[]; // data URIs
  logo: string; // data URI
};

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const sw = (hex: string) => `<span class="sw" style="background:${hex}"></span>`;
const st = (n: number) => (n === 1 ? " T" : n === 2 ? " TT" : "");

export function reportTitle(cab: Cabinet) {
  return `Rapportino ${cab.type} ${cab.code}`;
}

export function reportHtml(r: ReportInput) {
  const { cab, code } = r;
  const pal = COLOR_CODES[code].colors;
  const today = new Date().toLocaleDateString("it-IT");
  const it = r.intervention;
  const kind = it ? (KINDS.find((k) => k.key === it.kind)?.label ?? it.kind) : "";

  const info = [
    ["Committente", r.client || "–"],
    ["Punto", `${cab.type} ${cab.code} · ${TYPE_LABEL[cab.type] ?? ""}`],
    ["Operatore", cab.operator],
    ["Indirizzo", [cab.address, cab.city].filter(Boolean).join(", ")],
    ["Coordinate", `${cab.lat.toFixed(6)}, ${cab.lng.toFixed(6)}`],
    ["Anello", cab.ring || "–"],
    ["Rete / codice colori", COLOR_CODES[code].label],
    ["Tecnico", r.technician],
    ["Data intervento", it ? formatDate(it.date) : today],
    ...(it ? [["Tipo intervento", kind], ["Fibre giuntate", String(it.fibers_spliced)], ...(it.measured_loss_db != null ? [["Attenuazione misurata", `${it.measured_loss_db} dB${it.wavelength_nm ? ` @ ${it.wavelength_nm} nm` : ""}`]] : [])] : []),
  ];

  let scheme = "";
  if (r.scheme) {
    const { rows } = buildRows(code, r.scheme.cables_in, r.scheme.cables_out);
    const parts = r.scheme.cables_out
      .map((c, i) => {
        const rr = rows.filter((x) => x.outIdx === i);
        if (!rr.length) return "";
        const src = r.scheme!.cables_in[c.from_cable ?? 0];
        return `<h3>${esc(src?.name || "N−")} (${src?.capacity} fo) → ${esc(c.name || `N+ ${i + 1}`)} (${c.capacity} fo)</h3>
        <table><tr><th>TUB</th><th>FO</th><th>N−</th><th></th><th>N+</th><th>FO</th><th>TUB</th></tr>
        ${rr.map((x) => `<tr><td>${x.nTube}</td><td>${x.nFiber}</td><td class="l">${sw(x.nHex)} ${x.nColor.toUpperCase()}${st(x.nStripe)}</td><td>⇄</td><td class="l">${sw(x.pHex)} ${x.pColor.toUpperCase()}${st(x.pStripe)}</td><td>${x.pFiber}</td><td>${x.pTube}</td></tr>`).join("")}</table>`;
      })
      .join("");
    scheme = `<h2>Schema di giunzione · ${esc(r.scheme.name)}</h2><p class="meta">Rete: ${esc(COLOR_CODES[code].label)} · ${rows.length} giunzioni</p>${parts}`;
  } else if (cab.splices.length) {
    const c = (n: number) => pal[(n - 1) % 12];
    scheme = `<h2>Giunzioni registrate sul punto</h2><p class="meta">Rete: ${esc(COLOR_CODES[code].label)} · ${cab.splices.length} giunzioni</p>
    <table><tr><th>Tubetto IN</th><th>Fibra IN</th><th></th><th>Tubetto OUT</th><th>Fibra OUT</th><th>Perdita</th><th>Note</th></tr>
    ${cab.splices.map((x) => `<tr><td class="l">${sw(c(x.in_tube).hex)} T${x.in_tube} ${c(x.in_tube).name}</td><td class="l">${sw(c(x.in_fiber).hex)} F${x.in_fiber} ${c(x.in_fiber).name}</td><td>⇄</td><td class="l">${sw(c(x.out_tube).hex)} T${x.out_tube} ${c(x.out_tube).name}</td><td class="l">${sw(c(x.out_fiber).hex)} F${x.out_fiber} ${c(x.out_fiber).name}</td><td>${x.loss_db != null ? `${x.loss_db} dB` : "–"}</td><td class="l">${esc(x.note)}</td></tr>`).join("")}</table>`;
  }

  const ribs = r.ribs.length
    ? `<h2>Ribattiture ottiche</h2>${r.ribs
        .map(
          (f) => `<h3>${esc(f.pfs_code)}${f.splitter ? ` · Splitter ${esc(f.splitter)}` : ""}</h3>
      <table><tr><th>Ottico</th><th>Permuta</th><th>Note</th></tr>${f.ottici.map((o) => `<tr><td>${o.n}</td><td>${esc(o.permuta) || "–"}</td><td class="l">${esc(o.note)}</td></tr>`).join("")}</table>${f.notes ? `<p class="meta">${esc(f.notes)}</p>` : ""}`,
        )
        .join("")}`
    : "";

  const photos = r.photos.length ? `<h2>Documentazione fotografica (${r.photos.length})</h2><div class="ph">${r.photos.map((p) => `<img src="${p}"/>`).join("")}</div>` : "";

  return `<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(reportTitle(cab))}</title><style>
  @page{margin:14mm}body{font-family:Helvetica,Arial,sans-serif;color:#111;font-size:12px;margin:0}
  .hd{display:flex;align-items:center;justify-content:space-between;border-bottom:4px solid #D32F2F;padding-bottom:10px;margin-bottom:14px}
  .hd img{height:52px}.hd .t{text-align:right}.hd h1{margin:0;font-size:22px;color:#D32F2F;letter-spacing:1px}.hd small{color:#555}
  h2{font-size:15px;background:#101010;color:#fff;padding:6px 10px;margin:18px 0 8px;page-break-after:avoid}h3{font-size:13px;margin:12px 0 6px}
  table{border-collapse:collapse;width:100%}th{background:#eee;padding:5px;font-size:11px;text-align:center}td{border-bottom:1px solid #ddd;padding:4px;text-align:center}td.l{text-align:left}
  .info td{text-align:left;padding:5px 6px}.info td:first-child{color:#555;width:34%;font-weight:bold}
  .sw{display:inline-block;width:11px;height:11px;border-radius:6px;border:1px solid #555;vertical-align:middle}
  .meta{color:#555;font-size:11px}.work{white-space:pre-wrap;border:1px solid #ddd;padding:8px;border-radius:4px}
  .ph{display:flex;flex-wrap:wrap;gap:8px}.ph img{width:48%;border:1px solid #ccc;page-break-inside:avoid}
  .sign{display:flex;gap:30px;margin-top:30px}.sign div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center;color:#555}
  .ft{margin-top:20px;color:#888;font-size:10px;text-align:center}</style></head><body>
  <div class="hd"><img src="${r.logo}"/><div class="t"><h1>RAPPORTINO DI LAVORO</h1><small>Scheda d'intervento · ${today}</small></div></div>
  <table class="info">${info.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${esc(v)}</td></tr>`).join("")}</table>
  ${r.work ? `<h2>Lavori eseguiti</h2><div class="work">${esc(r.work)}</div>` : ""}
  ${scheme}${ribs}${photos}
  <div class="sign"><div>Firma tecnico · ${esc(r.technician)}</div><div>Firma committente</div></div>
  <div class="ft">COGEPA · Generato con CogepappGiuntisti</div></body></html>`;
}

export function reportSummary(r: Pick<ReportInput, "cab" | "client" | "work" | "technician" | "code">) {
  return [
    `RAPPORTINO DI LAVORO – COGEPA`,
    `Punto: ${r.cab.type} ${r.cab.code}`,
    `Indirizzo: ${[r.cab.address, r.cab.city].filter(Boolean).join(", ")}`,
    r.client ? `Committente: ${r.client}` : "",
    `Rete: ${COLOR_CODES[r.code].label}`,
    r.work ? `Lavori: ${r.work}` : "",
    `Tecnico: ${r.technician}`,
    `Data: ${new Date().toLocaleDateString("it-IT")}`,
  ]
    .filter(Boolean)
    .join("\n");
}
