# CCUS Policy Hub — Active Roadmap

> Last reviewed: 2026-12-23. This is the single active task queue for the 90-day `v1.2 Research Release` cycle.
> Product scope, non-goals, and stop rules: [PRODUCT_BOUNDARIES.md](PRODUCT_BOUNDARIES.md).
> Planning rationale: [2026-12-21 product maturity assessment (中文)](2026-12-21-product-assessment.md). Historical estimates and proposed targets are superseded by this roadmap.
> Live counts, localization parity, and dataset metadata: `src/data/quality_metrics.generated.json`, `public/data/dataset-versions.json`, and [policy-source-readiness.md](policy-source-readiness.md) (do not hand-maintain dynamic counts here).

## 1. Current Baseline & 90-Day Objective

- **Published mainline pointer (`origin/main`):** `ab643b6f` (`feat(map): upgrade facility map to MapLibre GL JS with storymapping and list sync`), succeeding `6fd5c76f` and `e28f1259` (#144). **Local unpushed Phase 1 commits (`main` ahead of `origin/main`):** Batch 3 evidence signoff, verification freshness distributions and tiered metadata, UI regression and 45Q evidence projection fixes, Batch 7 P0 URL repair/disposition application, and doc/formatting reconciliation (not yet pushed to Pages). Historical merged PRs (#102–#144) are recorded in Git history and `CHANGELOG.md`; closed unmerged experiments (#101, #107, #112, #115, #116) remain retired; fullscreen 3D globe exploration is parked on branch `exp/facility-globe` outside this cycle.
- **Core posture:** CCUS Policy Hub is a bilingual evidence-grounded research and data platform backed by SQLite SSOT (`agent/ccus-ai-agent/db/ccus_master.sqlite`) and deterministic static publication. It **does not build or evaluate a professional Q&A Agent**.
- **North Star metric:** **Verifiable Focus-Set Project Context Coverage** — the share of predefined Focus Set projects that simultaneously expose stable identity, country governance context, typed policy links, traceable sources, verification timestamps, and explicit uncertainty (`unknown` / `not_available` / `conflict`).
- **90-Day target (`v1.2 Research Release`):** Keep the proven static + SQLite architecture intact while shipping (1) a **transparent freshness and tiered-curation model** and (2) **6–8 flagship Project Passports** with direct policy evidence and timelines, validated by real external Agent data-consumption tasks.
- **Maintenance budget constraint:** Weekly human curation budget `[TBD: X h/week]`. After completing the first 3 flagship Passports and accompanying policy evidence packets, record actual per-item effort (AI-assisted prep + human signoff) before locking annual quotas.

## 2. Tiered Curation Policy

To keep long-term solo maintenance sustainable and eliminate misleading freshness signals, records are explicitly split into two maintenance tiers:

- **Focus Set (high-frequency curation):** 15–20 core policies and 6–8 flagship projects (spanning Nordic/European cross-border storage, North American tax incentives, UK/EU/China governance instruments, and 1 AIDC + CCS seed case). Committed review cadence: policies every 90 days, flagship projects every 180 days.
- **Baseline Archive (baseline / on-demand):** Remaining policy, facility, and facility-news records stay published as baseline records with explicit `last_verified_at` timestamps and `baseline` maintenance status rather than implying continuous verification.

## 3. Active 90-Day Queue (12 Weeks / 3 Phases)

### Phase 1 (Weeks 1–2): Debt Cleanup & Freshness Transparency

1. **Frontend regression fixes & 45Q citation surfacing (from Chromium review of `e28f1259`)**
   - **Policy navigation (`src/components/PolicyIndex.astro`, `src/components/PolicyDetail.astro`):** Fix the first-party `TypeError` when filtering for `45Q`, opening the IRA detail, switching languages, and returning to the directory (0 `pageerror` events across EN/ZH and 1440 px / 390 px).
   - **Facility search (`src/scripts/facilitiesIndex.ts`):** Fix the re-render drop so the first click/tap on `Northern Lights Phase 1` (while `Northern Lights` is typed and focused) opens facility `295` across all 4 language/viewport combinations.
   - **Comparison state (`src/components/LanguagePicker.astro`):** Preserve `?countries=norway,denmark,iceland` across EN/ZH language switches on `/compare/`.
   - **45Q evidence display:** Surface the reviewed 2024 frozen edition and `26 USC 45Q(d)` anchor on the IRA policy page, surface the 2025 OBBBA entry (`us-obbba-45q-2025`, human-reviewed/verified as of 2026-12-21 in Batch 3; `external_archive` edition `PLAW-119-21`), and show explicit evidence gaps when no frozen source exists—keeping record review, anchor review, and source currentness visually distinct.
2. **Original-source backlog closure ([#106](https://github.com/liuh886/ccus-policy-hub/issues/106))**
   - Resolve the remaining 3 P0 policy URL gaps in [policy-source-readiness.md](policy-source-readiness.md) (`cn-sd-eco-plan-14fym`, `ph-ccus-policy-framework-2025`, `ph-doe-ccus-roadmap-2024`) with verified official URLs or documented gap dispositions.
   - Complete human signoff for the 4 Batch 3 draft evidence packets in [source-evidence-review-sheet-batch3.md](source-evidence-review-sheet-batch3.md), starting with the `external_archive` pioneer `us-obbba-45q-2025`; keep unsigned packets in draft with explicit reasons.
   - Re-run deterministic projection and verify all 130 policy IDs remain accounted for in the readiness report.
3. **Minimal freshness & time-semantics upgrade**
   - Replace the single max-date `data_as_of` signal with distinct `published_at`, `last_verified_at`, and `next_review_due` fields (reserving `valid_from` / `valid_to` where applicable).
   - Surface verification-age distributions by entity type (policies / facilities / country profiles) and `Focus Set` vs `Baseline` labels on the quality page.
   - Reconcile `public/data/dataset-versions.json` so stale `2026-Q2` / `2026-06-24` labels no longer drift from actual verification records.

### Phase 2 (Weeks 3–8): 6–8 Flagship Project Passports & Deep Links

1. **Project Passport contract (human page + Agent JSON bundle)**
   - Define a unified, deterministic Passport projection reusing existing SQLite tables and evidence contracts: `Identity`, `Deployment`, `Value Chain`, `Typed Policy Links`, `Timeline`, `Evidence`, and `Uncertainty` (explicitly distinguishing undisclosed, not applicable, conflicting, and unverified fields).
2. **Structured flagship sample (6–8 projects covering all key themes in one slice)**
   - **Europe / Nordic (2):** Start with facility `302` (Hafslund Oslo Celsio, already carrying direct Longship evidence) + facility `295` (Northern Lights) to validate **Longship + cross-border CO₂ transport/storage**.
   - **North America (2):** 1 US 45Q project + 1 Canada CCUS ITC project to validate clause-level policy-to-project evidence chains.
   - **UK / EU / China (1–2):** Select high-evidence projects (e.g., EU Innovation Fund, UK Cluster Sequencing, or China CCER).
   - **AIDC + CCS seed case (1):** Stress-test demand-side chain fields (AI data center → power/fuel cell → CO₂ capture → transport → storage) using one independently verified case; do not scale before schema validation.
3. **Granular relationship semantics & lightweight timelines**
   - Extend direct `evidence` links in [facility-policy-relationship-model.md](facility-policy-relationship-model.md) with explicit relation subtypes (e.g., funded/awarded, shortlisted, contracted, permitted, publicly disclosed use), strictly separated from `country` / `subnational_region` geographic context.
   - Build human-verified milestone timelines (`Announced → FEED → FID → Construction → Commissioned → Operation`) **only for the 6–8 flagship projects** first; do not bulk-clean all 6,826 facility news items yet.
   - **Effort calibration gate:** Measure real hours spent on the first 3 Passports + evidence packets and adjust remaining Phase 2/annual targets accordingly.

### Phase 3 (Weeks 9–12): Data-Supply Verification & `v1.2 Research Release`

1. **External Agent data-supply verification (within `PRODUCT_BOUNDARIES.md`)**
   - Run 10–15 real research tasks (drawn from active CCUS research workflows) where an external Agent consumes only public `manifest.json`, compact `summary` slices, context bundles, and evidence indices.
   - Measure **data availability, citation/locator resolution, token/context efficiency, and explicit gap signaling**—do **not** benchmark LLM Q&A accuracy or legal conclusions.
2. **Release hardening & `v1.2 Research Release` publication**
   - Add `policies.json` and the published policy JSON Schema to release fingerprints, validate every policy record via the public consumer, and run post-deploy SHA-256 verification against served Pages artifacts (with local negative tests rejecting stale/wrong SHAs and unrecorded field mutations).
   - Publish the frozen `v1.2` snapshot with freshness report, changelog, 6–8 flagship Passports, updated evidence index, citation guide, known limitations, and next Focus Set review date.

## 4. Explicit Stop List (Deferred for This Cycle)

- No migration to Neo4j / graph databases, vector stores, or always-on backend APIs.
- No on-site Q&A chatbot, RAG pipeline, MCP server, or LLM answer-accuracy benchmarks.
- No bulk expansion to thousands of facilities or full-corpus cleaning of 6,826 facility news rows.
- No unattended LLM writes to SQLite.
- No broad visual redesign of the website.

## 5. Required Evidence for Each Implementation PR

- State the authoritative input and deterministic generated outputs; confirm byte-identical regeneration.
- Document schema/field semantics, missing-value states, source versions, review status, and language status.
- Include negative tests (stale SHA, missing/invalid IDs, unreviewed draft leakage, geographic-vs-direct-evidence conflation).
- Report exact release state: implemented on branch, merged on `main`, or published and verified on Pages.
- Justify any new table, script, or dependency against a concrete consumer or maintenance need.

See [PRODUCT_BOUNDARIES.md](PRODUCT_BOUNDARIES.md) for full ownership, exclusion, and stop criteria.
