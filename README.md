# TRACC Hatchery Portal — Fictional Field Test

**TEST ONLY — do not enter real turtle nesting records, staff personal details, tag numbers, research notes or GPS coordinates.** This repository is a visitor/staff interface prototype hosted on GitHub Pages. There is **no shared database, authentication or secure staff access**.

## Test pages

- [Visitor portal](https://anderanakahmad.github.io/TRACChatcheryTEST/)
- [Offline warden field PWA (fictional data only)](https://anderanakahmad.github.io/TRACChatcheryTEST/field.html)
- [Warden form (simulated role)](https://anderanakahmad.github.io/TRACChatcheryTEST/admin.html?role=warden)
- [Administrator review (simulated role)](https://anderanakahmad.github.io/TRACChatcheryTEST/admin.html)
- [Field test guide](https://anderanakahmad.github.io/TRACChatcheryTEST/testing.html)

## Why a new warden record is not visible immediately

1. Enter a **fictional** nest in the warden form and submit it.
2. The nest goes into a **pending** review request; submitting does **not** publish it.
3. On **the same device, in the same browser**, open the administrator page and approve the pending request.
4. Refresh the visitor portal in the same browser. The approved fictional nest should appear.
5. **Different phones do not share local demo data.** For testing a warden-to-admin handoff on different devices, send the downloaded request JSON file privately to the admin; the admin imports it and simulates approval in their browser. Other visitors still cannot see that approval automatically.

On GitHub Pages, `assets/config.js` currently uses `DATA_SOURCE: 'demo'`. The 256 fictional example nests (including 200 additional records across 2022–2026) are read from `data/demo-nests.json`. Local browser submissions are held in `localStorage`; they are not sent to GitHub or any backend.

For a *manual* shared public demonstration without a live database, an administrator would need to export **approved public-only** JSON, commit it as `data/nests.json`, and change `DATA_SOURCE` to `json`. **Never put review-request files, unpublished fields, staff-only data or protected research data in this public GitHub repository.**

## Official field-test limits

This demo can test mobile layout, validation, entry modes, the simulated approval flow, phases, light/dark mode, QR codes, filters and Excel export. It **cannot** test real secure user roles, automatic cross-device synchronization, private database permissions, live approvals, or production data security.

The relocation egg-count rule is: relocated eggs **exclude** broken and deformed eggs. Healthy and deformed **released hatchlings** both count toward release totals when documented.

See `testing.html` or `docs/FIELD_TEST_CHECKLIST.md` for the testing checklist.

## Excavation outcomes (field-test update)

The seven categories are Hatchlings (live recovered and released), Undeveloped, Stage 1, Stage 2, Stage 3, Dead Turtle (dead hatchlings found in the nest), Unsure. Count dead embryos still in eggs by stage. Counts are separate from relocation egg counts. Total released = cumulative healthy + deformed pre-excavation releases + live recovered hatchlings released. The fictional staff breakdown is seeded from `data/demo-excavation.json` for the admin demo, not included in public nest cards. As this is a public repository, these fictional breakdowns are not security-protected; never store genuine excavation data here. Live Supabase schema and validation must be updated and tested before production use.

## Offline field app V1 — Android and Apple iOS/iPadOS

Open [field.html](https://anderanakahmad.github.io/TRACChatcheryTEST/field.html) once online to cache its offline app shell and TRACC Pom Pom sector map. Then install to the home screen. On iPhone/iPad, use Safari's Share → Add to Home Screen; on Android, use Chrome's Install app/Add to Home Screen. Test an offline restart before any field visit.

The field app has **its own encrypted IndexedDB vault** (AES-GCM with PBKDF2 passphrase-derived key), separate drafts for multiple nest records, automatic local saving, an offline reference sector map, device GPS capture, editable WGS84 coordinates, manual sector designation, draft/ready states and encrypted JSON backup/restore. The original nesting GPS is separate from the hatchery placement reference. No passphrase is stored or sent to a server.

**Important limits:** The image map has not been georeferenced; tapping it saves only fractional image coordinates, not inferred GPS or an automatic sector. The browser geolocation API can capture device WGS84 coordinates when permitted; the device may fail to obtain a fix while offline or in poor reception. This demo **does not submit ready records, sync between devices, authenticate wardens, or securely handle real TRACC location data**. Do not enter real nesting coordinates or sensitive details in this public test app. The installed PWA may have different storage from the browser page; keep encrypted backups and the passphrase separately. Do not rely on web storage as the only copy.

Implementation files: `field.html`, `assets/field-app.js`, `assets/field-store.js`, `assets/field.css`, `field.webmanifest`, `field-sw.js`. Service-worker caching is narrowly scoped to the static public app shell and map, never protected field records. When a verified georeferenced map and sector polygons become available, a subsequent version can derive WGS84 coordinates and island sector from a selected map point. Production GPS data and review requests require role-restricted backend storage and audited synchronization.

## Expanded fictional dataset (December 2026)

The visitor demo contains **256 fully fictional approved nests**, with 200 new examples added to the existing 56. The relocation-date range is 3 January 2022 through 18 December 2026. Annual counts: 2022 = 40; 2023 = 40; 2024 = 40; 2025 = 66; 2026 = 70. The sample records use example species, sector codes, timing and varied nest milestones; **none of these figures are TRACC's real conservation results**. All original 56 demo records were preserved. Fictional research/excavation data for completed nests is in `data/demo-excavation.json`, and the generated release totals were validated against its component counts.

The visitor portal fetches the demo file without the HTTP cache, so it receives the updated base records on reload. Previously approved **browser-local** demo edits can still override matching seed IDs, and browser-local added records remain present; therefore individual testers may see counts different from the pristine 256-record baseline until resetting their local demo state.

## Visitor experience — simplified comparison and sector summaries (V17)

- The **Compare nesting seasons** panel is closed by default. Visitors can expand it to compare two years, then collapse it to keep the impact section uncluttered. Documented-release coverage remains visible when expanded.
- The island explorer offers **one set of seven public sector buttons (A–G)** and an **All sectors** reset. Selecting a letter updates the sector summary (nest count and species split) and the nest search results. The selected region can be opened in the existing 50-record-per-page nest browser.
- Visitor nest cards, detail dialogs and map links display **only the generalized A–G letter**, not detailed staff segment codes such as B1/B2/B3. Six pre-existing fictional records have only shore descriptions rather than A–G codes: these stay in All sectors and are labelled "Sector not specified" in public details. The other 250 records have recognized A–G letter codes.
- **Privacy caveat:** This is a PUBLIC, fictional-data GitHub Pages test repository. The existing field-reference JPG still visibly shows the numbered subdivisions, and public demo JSON still contains fictional detailed codes. UI aggregation is not authorization or data redaction. Before any real-data launch, provide a generalized visitor reference-map image and ensure the public API/server emits only approved coarse sector data; keep real detailed site references and GPS behind authenticated backend permissions. Do not store real nesting information in this repository.

## Visitor presentation and mobile nest browsing (V18)

- Public section headings, body-text line lengths, spacing, filter spacing and nest-card text hierarchy have been refined for desktop and phone layouts without adding visual components.
- Opening a nest from the public records list preserves the originating page and scroll position. A lightweight **Previous / Next** bar lets visitors browse nests in the current filtered and sorted result set without closing the detail dialog; crossing the 50-record page boundary updates the results page. On phone layouts the dialog also offers a textual **Back to nest results** control; it restores focus and the original position when no adjacent navigation occurred, or focuses the newly browsed record after adjacent navigation.
- The buttons have English and Bahasa Melayu labels, keyboard focus styles and touch-friendly targets. Deep-linked nest dialogs can also be opened without using the list. This is a UI behavior only and does not change staff records, GPS access or the fictional dataset.
- Behavior has been checked from source and static tests but still needs manual testing with mobile Safari/Chrome, browser back/forward, dark mode and long record dialogs. The original GitHub Pages demo limitations remain unchanged.

## Public map and UI cleanup (V19)

- The visitor section now loads `assets/pom-pom-sectors-public.svg`: a lightweight illustrated overview of the seven broad beach sectors, derived by visually simplifying TRACC's confirmed reference layout. The public SVG shows labels A–G only, and has no numbered sub-sectors or exact nest GPS markers. It is **an illustrative overview, not a measured or navigation-grade map**, and should be reviewed by TRACC before using as an authoritative boundary product.
- The original `assets/pom-pom-sector-map.jpg` remains in the repository for continuity with the **fictional-data test** and must not be assumed to be removed from public access by hiding it in visitor UI. Public JSON still contains fictional detailed segment codes; real production data must be coarse-grained server-side.
- The nest-record heading's decorative star and redundant explanatory hints below the sector count and phase filters were removed. Previous and Next controls in the nest modal now use equal widths.
