# CCUS Policy Hub — Active Roadmap

> Last reviewed: 2026-12-25. This is the single active task queue for the 90-day `v1.2 Research Release` cycle.
> Product scope, non-goals, and stop rules: [PRODUCT_BOUNDARIES.md](PRODUCT_BOUNDARIES.md).
> Planning rationale: [2026-12-21 product maturity assessment (中文)](2026-12-21-product-assessment.md). Historical estimates and proposed targets are superseded by this roadmap.
> Live counts, localization parity, and dataset metadata: `src/data/quality_metrics.generated.json`, `public/data/dataset-versions.json`, and [policy-source-readiness.md](policy-source-readiness.md) (do not hand-maintain dynamic counts here).

## 1. Current Baseline & 90-Day Objective

- **Published mainline pointer (`origin/main`):** `ab643b6f` (`feat(map): upgrade facility map to MapLibre GL JS with storymapping and list sync`), succeeding `6fd5c76f` and `e28f1259` (#144). **Local unpushed `main` commits (not yet pushed to Pages):** Phase 1 convergence (`00a73dbb`–`522325ac`, incl. Batch 3 signoff, verification freshness distributions, UI/45Q fixes, and **P0** Batch 7 URL repairs `821badde`); **P1** Focus Set tiering manifest and deterministic time semantics (`9538e981`); **P3** `policies.json` release fingerprinting, strict policy schema, and `verify-live` (`e7c03eaa`); **P2** nullable `relation_subtype` (`810a168a`) plus Project Passport contract, Wave 1 honest drafts (`302`, `295`, `458`), and detail UI (`1acfd029`); and consistency-audit CI-parity fix (`e1c67deb`). Historical merged PRs (#102–#144) are recorded in Git history and `CHANGELOG.md`; closed unmerged experiments (#101, #107, #112, #115, #116) remain retired; fullscreen 3D globe exploration is parked on branch `exp/facility-globe` outside this cycle.
- **Core posture:** CCUS Policy Hub is a bilingual evidence-grounded Context Infrastructure platform backed by SQLite SSOT (`agent/ccus-ai-agent/db/ccus_master.sqlite`) and deterministic static publication, designed for both human researchers and external AI agents.
- **North Star metric:** **Verifiable Focus-Set Project Context Coverage** — the share of predefined Focus Set projects that simultaneously expose stable identity, country governance context, typed policy links, traceable sources, verification timestamps, and explicit uncertainty (`unknown` / `not_disclosed` / `unverified` / `conflict`).
- **90-Day target (`v1.2 Research Release`):** Keep the proven static + SQLite architecture intact while shipping (1) a **transparent freshness and tiered-curation model** and (2) **6–8 flagship Project Passports** with direct policy evidence and timelines, validated by real external Agent data-consumption tasks.
- **Effort calibration:** Record actual per-item prep + human signoff effort across the first 3 flagship Passports and accompanying policy evidence packets before locking annual curation quotas.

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
   - Resolve the remaining 3 P0 policy URL gaps in [policy-source-readiness.md](policy-source-readiness.md) (`cn-sd-eco-plan-14fym`, `ph-ccus-policy-framework-2025`, `ph-doe-ccus-roadmap-2024`) with verified official URLs or documented gap dispositions _(applied locally in `821badde`; `cn-sd-eco-plan-14fym` description cleanup pending)_.
   - Complete human signoff for the 4 Batch 3 draft evidence packets in [source-evidence-review-sheet-batch3.md](source-evidence-review-sheet-batch3.md), starting with the `external_archive` pioneer `us-obbba-45q-2025`; keep unsigned packets in draft with explicit reasons _(signed off locally in `16b272ce`)_.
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

## 4. Deferred Beyond v1.2 (Not Active This Cycle)

**Permanent red line:**

- No unattended LLM writes to SQLite.

**Cycle-scoped deferrals (re-evaluated post-v1.2 against real consumer demand):**

- Neo4j / graph databases, vector stores, or always-on backend APIs.
- On-site Q&A chatbot, RAG pipeline, MCP server, or LLM answer-accuracy benchmarks.
- Bulk expansion to thousands of facilities or full-corpus cleaning of 6,826 facility news rows.
- Broad visual redesign of the website.

## 5. Required Evidence for Each Implementation PR

- State the authoritative input and deterministic generated outputs; confirm byte-identical regeneration.
- Document schema/field semantics, missing-value states, source versions, review status, and language status.
- Include negative tests (stale SHA, missing/invalid IDs, unreviewed draft leakage, geographic-vs-direct-evidence conflation).
- Report exact release state: implemented on branch, merged on `main`, or published and verified on Pages.
- Justify any new table, script, or dependency against a concrete consumer or maintenance need.

See [PRODUCT_BOUNDARIES.md](PRODUCT_BOUNDARIES.md) for full ownership, exclusion, and stop criteria.

## 6. Long-Term Research Track (Post-v1.2): Computational Policy Observatory

> This post-`v1.2` research track mirrors §11 of the project PRD. It does **not** expand `v1.2 Research Release` scope or alter the deferrals in §4.

- **Strategic shift:** Evolve the governance-comparison module from a descriptive matrix into an explanatory **Computational Policy Observatory**—not another global CCS policy leaderboard—explaining why jurisdictions diverge, how instruments interact, and why projects advance or stall.
- **Core research question:** _"How do different configurations of policy instruments and institutional arrangements shape the deployment pathways of carbon capture, utilization and storage across jurisdictions?"_

### Three Coexisting Capabilities of the Same Knowledge Base

These three layers should be understood as **three coexisting capabilities of one knowledge base** (sharing the same SQLite SSOT and verifiable static Context Infrastructure), **not** three sequential software versions:

| Dimension           | Policy Database        | Policy Observatory                         | Policy Laboratory                            |
| ------------------- | ---------------------- | ------------------------------------------ | -------------------------------------------- |
| **Core capability** | Information retrieval  | Explanation and comparison                 | Simulation and prediction                    |
| **Core question**   | What exists?           | Why do jurisdictions differ?               | What happens if something changes?           |
| **Primary object**  | Policy documents       | Institutions and mechanisms                | Computable systems                           |
| **Primary action**  | `Search`               | `Compare`                                  | `Experiment`                                 |
| **Data form**       | Documents and facts    | Attributes, relationships, and time series | Parameters, functions, and probability dist. |
| **Method**          | Information extraction | Comparative analysis                       | Simulation and hypothesis testing            |
| **Update mode**     | Add new facts          | Revise existing understanding              | Update models and posterior beliefs          |

**Alignment with the current baseline:** `Policy Database` is the live foundation (facts, frozen sources, tiered freshness, Agent-ready static contracts); `Policy Observatory` maps to governance comparison plus the planned `O0`–`O3` structured attributes, networks, and mechanism comparisons; `Policy Laboratory` maps to `O4` and future offline hypothesis testing, counterfactuals, and posterior updates on verified event histories.

### Hypotheses & Falsification Conditions

- **H1 (Policy-mix coherence > single-instrument peak intensity):** Instrument-mix coherence and core institutional completeness explain deployment outcomes better than any single instrument's headline generosity.
  - _Falsification:_ After controlling for geology, legacy EOR, and industrial structure, jurisdictions relying on a single high-intensity instrument still systematically outperform lower-peak but coherent, institutionally complete mixes.
- **H2 (Equifinality / multiple viable pathways):** Distinct political economies achieve viable CCS deployment through multiple pathways rather than one optimal model.
  - _Falsification:_ Nearly all successful deployments converge at high coverage and consistency onto a single policy-configuration archetype instead of multiple institutional paths.
- **H3 (Credibility & risk allocation > nominal incentive strength):** Policy credibility and risk-allocation mechanisms predict Announced → FID conversion better than nominal subsidy/credit rates.
  - _Falsification:_ In time-varying competing-risks event-history models (FID vs Cancelled/Suspended vs censored), nominal incentive intensity (`$/tCO₂`) consistently outperforms credibility (statutory commitment, durability, fiscal rigidity) and risk allocation (permitting certainty, long-term liability transfer).

### Methodological Pipeline

```text
Policy Mix + IAD
  → OECD CAPMF + IG-lite
  → Gower Distance + Clustering
  → Network Analysis + fsQCA (k ≤ 4–5)
  → Survival Analysis + Hierarchical Bayesian
```

### Modeling Progression Gates

Theory and hypotheses may lead data collection to prioritize curation; as analyses advance from exploratory framing to formal causal or mechanism inference, apply these progression gates:

- **Objective structured coding over editorial scores:** Use anchor-backed structured variables (e.g., CAPMF-CCUS / IG-lite) rather than ceiling-compressed editorial 0–100 `policy_analysis` scores (e.g., `strategic` mean `87.2`) for fsQCA or Bayesian inference.
- **Polycentric jurisdiction units:** Split federal and subnational units (e.g., US federal + LA/TX/CA/WY/ND; Canada federal + AB/SK). Baseline (2026-12-25): `65` country profiles, `26` with `≥ 2` policies, `35` with `≥ 1` Operational / Under construction / FID record.
- **Verified event histories before formal H3 testing:** Assemble `100–200` verified commercial-scale project event histories including Cancelled/Suspended cases before formal survival modeling (baseline: `1,110` facilities, `272` non-null `fid`, `877` `Planned` right-censored, `77` `Cancelled`, mostly year-granularity).
- **Small-N fsQCA discipline:** With `N ≈ 15–25` active jurisdictions, target `k ≤ 4–5` conditions per truth table, paired with sensitivity checks, negative-case analysis, and Project Passport process tracing.
- **Offline modeling runtime:** Execute modeling offline against SHA-256 locked public JSON resolved through `manifest.json`, keeping the static publication site lean and reproducible.

### Staged Phases (`O0`–`O4`)

- **O0 (Codebook & preregistration):** Policy Mix + IAD codebook, IG-lite (ADICO) template, confounder table, and preregistered falsification thresholds.
- **O1 (`v1.3`):** CAPMF-CCUS + IG-lite anchor-backed coding for the `20` Focus Set policies and `15–25` jurisdictions (incl. key states/provinces) with inter-coder checks.
- **O2 (`v1.3–v1.4`):** Gower distance + bootstrap-validated clustering + two-mode policy-instrument network; exploratory archetypes with uncertainty labels on `/compare/`.
- **O3 (`v1.4`):** fsQCA mechanism tests for H1/H2 with published truth tables, calibration anchors, replication code, and Project Passport process tracing.
- **O4 (`v1.5`):** Time-varying survival analysis + quarterly hierarchical Bayesian posterior updates testing H3, archived to Zenodo DOI.

## 7. Planned Platform & Toolchain Upgrades (Post-v1.2)

- **Astro `5.17.1` → `7.x` + Cloudflare `cf` CLI migration (branch `chore/upgrade-astro-7`):**
  - _Current posture:_ Pure static output (`output: 'static'`, `Node 24`), deployed to both GitHub Pages (`https://liuh886.github.io/ccus-policy-hub/`) and Cloudflare Workers Static Assets (`https://ccus-policy-hub.ihaoz.workers.dev` via `wrangler.jsonc`). `cf migrate` currently requires **Astro 7+**, so `wrangler.jsonc` remains the deployment config for this repo until the upgrade while `cf` (`1.4.0`) handles account/resource operations.
  - _Expected gains:_ Rust `.astro` compiler (`oxc` + Lightning CSS), Vite 8 / Rolldown, and Rust Markdown pipeline (Sätteri) for ~15%–61% faster builds across 2,560+ pages; unified `cloudflare.config.ts` via `cf migrate` (retiring `wrangler.jsonc`); native CSP / Fonts API (from Astro 6) and `astro dev --background` JSON diagnostics.
  - _Migration gates (before merging to `main`):_
    1. Run `pnpm dlx @astrojs/upgrade` on an isolated branch and align `@astrojs/check`, `@astrojs/sitemap`, `@astrojs/rss`, `@tailwindcss/vite`, `eslint-plugin-astro`, and `prettier-plugin-astro`.
    2. Audit Zod v4 schema compatibility (`src/content/config.ts`) and fix strict Rust parser errors (unclosed/mis-nested HTML tags, JSX inline-whitespace shifts).
    3. Pass `pnpm lint`, `pnpm test`, `pnpm exec astro check`, `pnpm search:verify`, and `verify-dist-links.mjs` under **both** default `/ccus-policy-hub/` and root `SITE_BASE=""` builds.
    4. Run Playwright visual/functional regression on `/`, `/policy/`, `/facilities/` (map + search), `/compare/`, `/docs/esg30-report-3-6/`, `/search/`, and `/monograph/ccs-handbook.html#ch05`.
    5. Run `cf migrate --dry-run` → `cf migrate`, resolve any `TODO(@cloudflare)` items in `cloudflare.config.ts`, update `.github/workflows/deploy.yml` `deploy-cloudflare` from `wrangler` to `cf`, and remove `wrangler.jsonc`.
