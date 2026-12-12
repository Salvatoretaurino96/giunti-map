# CogepappGiuntisti — PRD

## Original problem statement
"Crea un app per giuntisti fibra ottica, infrastruttura open fiber - fibercop per trovare armadio stradali schemi di giunzione ecc". App name: CogepappGiuntisti.
User choices: all features (map, splice schemes, cabinet DB, interventions registry, optical budget calculator); email/password login; crowdsourced manual entry + demo data; photo upload with cloud storage; red & black design.

## Architecture
- Expo Router (SDK 58) frontend, FastAPI + MongoDB backend, JWT auth (bcrypt), Emergent Object Storage for photos.
- Map: Leaflet + Esri dark tiles inside WebView (native) / iframe (web).
- Tabs: Mappa, Armadi, Registro, Calcolo (NativeTabs on iOS 26+, JS Tabs otherwise). Stack screens: cabinet/[id], cabinet/form, cabinet/splice, intervention/new, profile, login, register.

## Personas
Field fiber jointers / technicians working on Open Fiber & FiberCop networks; team leads.

## Implemented (2026-12-08)
- Register/login/logout, session persistence, protected routes
- Map with type filters (ROE, PFP, PFS, MUFFOLA, PTE, ARMADIO), preview card, GPS locate (permission flow)
- Cabinet DB: search/filter, detail (Info, Schemi, Foto, Storico), create/edit (GPS + reverse geocode), delete (creator only), navigation link
- Splice schemes with TIA-598 colors (24 tubes × 12 fibers), "save & next fiber", per-splice loss
- Photo upload (camera/gallery) to object storage, authenticated display
- Interventions registry (all/mine), create, delete own
- Optical budget calculator (wavelength, km, splices, connectors, splitter, TX/sensitivity → loss/RX/margin), save to registry
- Profile with stats and network-point legend
- Demo data: 8 cabinets (Milano/Roma) + demo user demo@cogepapp.it / Demo1234!

- 2026-12-08: Login/register header now shows the COGEPA logo (assets/images/cogepa-logo.png) on a white panel instead of the stock photo

## Backlog
- P1: Offline mode / cache for areas with no signal
- P1: PDF/Excel export of interventions for reports
- P2: Pin clustering on map, CSV import of cabinets
- P2: Team roles (capo squadra), photo annotations

## 2026-12-08 — Import massivo + Strumenti (Fiber Tools style)
- Admin-only bulk import (ADMIN_EMAILS in backend/.env, demo@cogepapp.it for now): CSV/XLSX/XLS up to 80MB, auto column detection + manual mapping, defaults, validation summary (errors per row, new vs update, duplicates, per-region blocks), commit per region in background with progress; existing codes updated (photos/splices kept). Template at /api/import/template.
- Map: bbox loading + server clustering (handles 100k+ points); Armadi list paginated; cabinets have region + ring.
- Strumenti tab: PFS cartoline/quartine, PTE verifica tubetto, codici colore (FiberCop/TIM, TIA-598-C), ribattiture ottici (shared PFS folders), barcode Code 128 (fullscreen, recent), posizioni per anello (near me + navigation), schema di giunzione multi-cavo N−/N+ (save shared, PDF, copy/share), budget ottico.
- Offline: react-query cache persisted on device (7 days).
- Pending/backlog: Foto/Video GPS with stamp, barcode scanning via camera, Open Fiber/Enel/Infratel color tables (need confirmed specs), Google Sheets sync, FiberCop modules management, admin UI to promote users, CSV/Excel export of schemes.
- 2026-12-08: Codici colore tool: "Per tipo di cavo" mode (12–432 fo, tube size auto 12/24/36) → tube number + tube color + fiber color (with tacchettature), tappable cable structure table
- 2026-12-08: Imported Fiber Tools backup (owner-authorized internal use) via backend/scripts/import_fibertools.py: 104,704 PFS positions (0 discarded), type PFS, source "Fiber Tools", ring, region/province from code prefix (48,581 inferred from nearest coded points), operator "Non indicato"; 169 ribattiture folders (104 PFS, 102 linked to a point; permuta = PTE, fibra in note). Cabinet detail shows linked ribattiture + "Fonte" badge. Technician names in the backup were NOT imported.
- 2026-12-08: Added Open Fiber (ST 1701) and Enel 12-fiber sequences (user-provided from real splice schemes) to Codici colore, cable calc, PTE and multi-cable schema; FiberCop labelled ST 908 (verified identical). Schema text export now follows Fiber Tools format (Rete:, N- n:, == A -> B ==, T F COLOR <-> COLOR F T).
- 2026-12-08: Added BUL Infratel sequence; TIA-598-C verified (12 renamed Acqua→Turchese).
- 2026-12-08: Credit "Creato da Salvatore Taurino" on login/register footer and Profile app info.
- 2026-12-08: Foto GPS (/tools/foto-gps, also from cabinet Foto tab): location+camera permission flow, nearest PFS (GET /api/cabinets/nearest) selectable, address via device geocoder or server Nominatim (/api/geocode/reverse, cached), server-side stamp burn-in with Pillow (backend/photo_stamp.py: dark box PFS/anello, indirizzo, lat/lng, data ora, tecnico + COGEPA logo white box) via POST /api/photos/gps; saved to object storage + cabinet photos, then to gallery (expo-media-library legacy, write-only permission).

## Iteration 5 (Dec 2026)
- Donation button in Profile ("Sostieni l'app con una donazione" -> paypal.me/SalvatoreTaurino901)
- New-user approval: register -> status pending (403 on data), /pending screen; admins approve/reject in Profile -> Richieste iscrizione. Owner admin: salvatoretaurino1603@blu.it (auto admin on register).
- Proponi posizione (/tools/proponi): new points or corrections with GPS, photos (max 6), notes; admin review /admin/proposals with map + photos; approve creates/updates cabinet atomically.

## Iteration 6-7 (Dec 2026)
- Foto GPS: web picker opens synchronously; GPS timeout 12s, skip button, no-GPS message, retry, manual coords; save without coords.
- Demo credentials removed from login screen.
- Rapportino lavoro PDF (/tools/rapportino): COGEPA header, intervention data, photos, scheme with network color code, ribattiture, signatures; native share sheet (WhatsApp), web print via hidden iframe + wa.me summary.
- All "Fiber Tools" references removed from data (source, notes, created_by_name) and scripts (renamed import_backup_pfs.py).
- FiberCop CRO/CNO import (scripts/import_fibercop_cro_cno.py): 98,925 imported (57,391 CRO, 41,534 CNO), 15 discarded. New types CRO/CNO.
- Reverse geocode fallback to nearest known point address.

## Iteration 8: Open Fiber POP/PCN import (scripts/import_openfiber_pop.py): 6,214 imported (6,111 POP, 103 PCN), 3 duplicates discarded. New types POP/PCN.

## Iteration 9: two separate maps (tabs FiberCop /mappa and Open Fiber /openfiber + switch on map), Armadi network switch, operator filter on map/nearest/list; backup PFS -> Open Fiber; city clean-up scripts/fix_cities.py (CRO comuni as reference); login shows only COGEPA logo + GIUNTISTI-IMPIANTISTI + form + credit.
- pass2 (scripts/fix_cities_pass2.py): PFS city from ring, incoherent cities cleared, province names uniform.
