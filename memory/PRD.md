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
