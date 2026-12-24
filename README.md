<div align="center">

<img src="https://raw.githubusercontent.com/liuh886/ccus-policy-hub/main/public/logo_optimized.svg" width="120" height="120" alt="CCUS Policy Hub Logo" />

# CCUS Policy Hub

### Verifiable Context Infrastructure for Carbon Capture, Utilization, and Storage

[![Deploy Status](https://github.com/liuh886/ccus-policy-hub/actions/workflows/deploy.yml/badge.svg)](https://github.com/liuh886/ccus-policy-hub/actions)
[![Built with Astro](https://img.shields.io/badge/Built%20with-Astro-ff5a03.svg)](https://astro.build)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.21110615.svg)](https://doi.org/10.5281/zenodo.21110615)

[**English**] | [**简体中文**](./README.zh.md)

[Live Site](https://liuh886.github.io/ccus-policy-hub/) · [Data Manifest](https://liuh886.github.io/ccus-policy-hub/data/manifest.json) · [Quality & Freshness](https://liuh886.github.io/ccus-policy-hub/data/quality.json) · [Product Boundaries](docs/PRODUCT_BOUNDARIES.md) · [Roadmap](docs/ROADMAP.md) · [DOI](https://doi.org/10.5281/zenodo.21110615)

</div>

---

> **Product scope:** CCUS Policy Hub publishes bilingual, evidence-grounded CCUS research data for human readers and **Agent-ready static contracts**. It does **not** operate an in-site Q&A Agent, issue live legal-validity rulings, make automated project-eligibility decisions, or host an LLM inference service. Scope and stop criteria live in [Product Boundaries](docs/PRODUCT_BOUNDARIES.md); execution order lives in [Roadmap](docs/ROADMAP.md).

---

## Why Context Infrastructure?

AI agents and researchers working on CCUS rarely fail for lack of webpages; they fail because policy rules, facility records, relationship claims, and freshness caveats are scattered, untyped, and unverified. CCUS Policy Hub treats curated context as a static, auditable engineering artifact built on four promises:

- **Grounded:** Authoritative records originate in a single SQLite database (`agent/ccus-ai-agent/db/ccus_master.sqlite`) backed by official sources, frozen evidence snapshots, SHA-256 hashes, and UTF-16 quote offsets where available.
- **Typed:** Policies, facilities, countries, context bundles, evidence packets, passports, and facility-policy links ship with versioned JSON Schemas and explicit `link_type` / nullable `relation_subtype` semantics separating direct evidence from geographic context.
- **Honest about freshness & gaps:** Per-entity verification distributions, Focus Set vs. Baseline Archive tiering, an explicit missing-value taxonomy, draft separation, and `currentness: not_verified` flags prevent partial updates from masquerading as uniform real-time truth.
- **Verifiable:** Standalone zero-server consumer CLIs validate manifests, schemas, hashes, anchors, and release fingerprints—both locally against static files and post-deploy against live GitHub Pages.

```mermaid
flowchart LR
    A["Official Sources\n(laws, regulators, IEA & operators)"] --> B[("SQLite SSOT\nccus_master.sqlite")]
    B --> C["Deterministic Projections\n(audits, parity, JSON Schemas, SHA-256)"]
    C --> D["Astro Site\n(bilingual research UI + Pagefind)"]
    C --> E["Static Agent Interface\n(manifest, summary, context, evidence, passports)"]
```

- **SSOT:** `agent/ccus-ai-agent/db/ccus_master.sqlite`.
- **Published content layer:** `src/content/policies/{en,zh}` and `src/content/facilities/{en,zh}`.
- **Public data layer:** `public/data/*.json`, `public/data/schemas/`, `public/data/discovery/catalog.schema.json`, plus build-time `dist/data/release.json`.
- **Frontend stack:** Astro 5, Tailwind CSS 4, Chart.js, **MapLibre GL JS**, and Pagefind, deployed statically via GitHub Pages.

---

## Live Snapshot & Tiered Curation

Counts and dates below reflect the live generated artifacts in [`public/data/quality.json`](public/data/quality.json), [`public/data/dataset-versions.json`](public/data/dataset-versions.json), and [`public/data/manifest.json`](public/data/manifest.json). Prefer fetching those endpoints dynamically instead of hard-coding counts downstream.

### Published Corpus

| Dataset               | Count / Status                                          | Verification range (`dataset-versions.json` / `quality.json`) |
| --------------------- | ------------------------------------------------------- | ------------------------------------------------------------- |
| Policy records        | **130** (`124` reviewed, `6` draft)                     | `2026-02-07` to `2026-10-28`                                  |
| Facility records      | **1,110** (`248` missing est. capacity)                 | `2026-03-28` to `2026-04-03`                                  |
| Country profiles      | **65**                                                  | `2026-03-19` to `2026-09-09`                                  |
| Typed policy links    | **4,801** (`10` verified direct `evidence`)             | See relationship breakdown below                              |
| Facility news rows    | **6,826** across `1,045` facilities (`5,298` titled)    | Baseline archive (not yet bulk-cleaned)                       |
| Metadata last checked | `2026-12-21`                                            | `data_as_of` = `2026-10-28` (max single-record audit date)    |
| Source-URL gap status | **0** P0 URL gaps (`130/130` URLs, `0` missing sources) | [Policy Source Readiness](docs/policy-source-readiness.md)    |

> `data_as_of` is the latest single-record `provenance_last_audit_date` across tables, **not** a uniform verification date for all records. A facility record is not always equivalent to one unique real-world project, especially when capture, transport, storage, and full-chain components are recorded separately.

### Context Infrastructure Artifacts

| Artifact                               |       Count | Notes                                                                                                                                                         |
| -------------------------------------- | ----------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compact `summary/` slices              |       **3** | `facilities-distribution.json` (`1,110`), `policies-index.json` (`130`), `countries-brief.json` (`65`)                                                        |
| Bilingual `context/` bundles           |      **20** | `9` policies + `1` policy family (`us-section-45q`) × `en`/`zh`; `evidence_level: record_summary` only                                                        |
| Verified `evidence/` packets / anchors | **12 / 14** | `11` `git_inline` + `1` `external_archive` (`us-obbba-45q-2025`); all `14` anchors human-reviewed (`coverage: historical_snapshot`, `currentness` unverified) |
| `discovery/catalog.json` entries       |      **14** | `12` `public_frozen_text` (`verified`) + `2` `private_original_metadata` (`draft`: `gccsi-ccus-progress-china-en`, `uk-energy-act-2023-enacted`)              |
| Wave 1 Project Passports               |       **3** | `6` bilingual EN/ZH files (`295`, `302`, `458`) — **drafts pending human signoff**, not yet promoted as human-verified                                        |
| Reviewed analysis localizations        |     **299** | Source-bound ZH translations out of `649` analytical dimensions (`350` remain explicit EN fallback)                                                           |

> See [Policy Source Readiness](docs/policy-source-readiness.md) for original-source triage: **`0` P0 URL gaps** (`98` P1, `32` P2; `66` policies are quarantined as `ARCHIVE_URL_CHANGED_SINCE_CAPTURE` relative to the `2026-10-30` capture inventory, and `currentness` remains unverified across snapshots).

### Tiered Curation Schedule

To keep solo maintenance sustainable and avoid implying continuous verification of the entire corpus, records are split into two maintenance tiers ([`scripts/data/focus-set.json`](scripts/data/focus-set.json)):

| Tier                 | Policies                                                                                                       | Facilities                                                                                                                                   | Review cadence                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| **Focus Set**        | **20** (`20/20` dated, `18/20` ZH complete; verified `2026-02-07`–`2026-10-28`; due `2026-05-08`–`2027-01-26`) | **7** flagships (`4/7` with evidence link; verified `2026-03-28`; due `2026-09-24`) + **1** reserved `AIDC + CCS` slot (`pending_ingestion`) | Policies: **90d** · Facilities: **180d** |
| **Baseline Archive** | **110**                                                                                                        | **1,103**                                                                                                                                    | On-demand                                |

---

## Consume as Context Infrastructure

External AI agents, scripts, and researchers can consume the full static contract without running this repository's server or any LLM.

### Static Endpoints

| Endpoint                                   | Description                                                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `/data/manifest.json`                      | Authoritative index of datasets, SHA-256 fingerprints, schemas, documentation, and known limitations                |
| `/data/summary/index.json`                 | Compact pre-aggregated slices (`facilities-distribution.json`, `policies-index.json`, `countries-brief.json`)       |
| `/data/context/index.json`                 | 20 bilingual policy & policy-family context bundles (JSON + Markdown, `record_summary` level)                       |
| `/data/evidence/index.json`                | 12 verified frozen official source packets and 14 human-reviewed anchors (historical snapshots)                     |
| `/data/discovery/catalog.json`             | 14-entry source discovery catalog spanning archived HTML snapshots and private PDF metadata                         |
| `/data/policies.json`                      | 130 policy records with bilingual metadata, provenance, and analytical dimensions                                   |
| `/data/facilities.json`                    | 1,110 facility records with capacity, status, coordinates, precision, and metadata                                  |
| `/data/countries.json`                     | 65 country governance profiles with regulatory pillars                                                              |
| `/data/relationships.json`                 | 4,801 typed facility-policy associations (`link_type`, nullable `relation_subtype`, evidence, review status)        |
| `/data/passports/index.json`               | 3 Wave 1 Project Passports (`6` EN/ZH JSON files) — **drafts pending human signoff**                                |
| `/data/policy-analysis-localizations.json` | 299 source-bound ZH analytical translations (missing entries fall back explicitly to English)                       |
| `/data/quality.json`                       | Per-entity freshness distributions, tiering metrics, parity, coordinate precision, and gap counts                   |
| `/data/dataset-versions.json`              | Dataset archive labels, verification date ranges, and last-checked metadata                                         |
| `/data/release.json`                       | Build-time commit and manifest fingerprint (generated into `dist/data/release.json`; **not** a factual review date) |
| `/data/schemas/`                           | 13 JSON Schemas (+ `/data/discovery/catalog.schema.json` = `14` schema entries listed in `manifest.json`)           |
| `/llms.txt`                                | Concise AI-agent discovery guide                                                                                    |
| `/llms-full.txt`                           | Extended field, evidence, and usage documentation                                                                   |
| `/api/policies.csv`                        | Flat CSV extract of the 130 Chinese policy records                                                                  |

### 3-Line Consumer Verification

Run the standalone zero-server verifiers against the local `public/` snapshot:

```bash
pnpm data:consume --root public
pnpm evidence:consume --root public
pnpm catalog:consume --root public
```

To verify the live GitHub Pages deployment instead (matching the `verify-live` job in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)), replace `--root public` with `--manifest-url https://liuh886.github.io/ccus-policy-hub/data/manifest.json` (and optionally `--expect-commit <sha>`).

### Recommended Consumption Steps

1. Fetch `/data/manifest.json` first and discover active paths, schemas, and `source_db_sha256`.
2. Check `/data/quality.json` and `/data/dataset-versions.json` for per-entity freshness, tiering, and open gaps.
3. Prefer `/data/summary/`, `/data/context/`, and `/data/evidence/` before downloading full multi-megabyte tables.
4. Validate every payload against its published JSON Schema (`/data/schemas/` and `/data/discovery/catalog.schema.json`).
5. Inspect `link_type`, `relation_subtype`, missing-value states, and `currentness` before drawing conclusions.

---

## Explore as a Human Researcher

The static site renders the same governed projections across five research modules:

1. **Global Policy Access Console:** Interactive world map and bilingual directory covering market-access conditions, incentives, legal weight, review status, sources, dates, and linked facilities.
2. **Facility Intelligence Workspace:** Upgraded to **MapLibre GL JS** with storymapping and list sync. Filter by country, region, sector, status, and facility type; inspect recorded capacity, coordinate precision, hub, operator, partners, and provenance.
3. **Embedded Project Passports (Wave 1 Drafts):** Shown on Wave 1 flagship facility pages (`302` Hafslund Oslo Celsio, `295` Northern Lights Phase 1, `458` CF Industries blue ammonia Donaldsonville (LA)), strictly separating verified direct evidence, unverified candidates, and geographic context. All Wave 1 Passport supplements remain **drafts pending human signoff** — see the [Wave 1 Review Sheet](docs/project-passport-review-sheet-wave1.md).
4. **Capacity Growth & 2026 Global Project Landscape:** Time-series workspace (year priority: **operation → FID → announcement**) pairing **Pipeline** (`Planned + Under construction + Operational`) with **Committed** (`Under construction + Operational`), plus a current snapshot of status share and nested regional bars with capacity vs. count toggles. Cancelled, suspended, and decommissioned records are disclosed separately.
5. **Governance Benchmarking & Deployment Comparison:** Side-by-side comparison of regulatory pillars (pore-space rights, liability transfer, financial assurance, permitting, CO₂ legal status, cross-border rules), the Governance–Deployment Matrix, and global maturity views paired with method notes and evidence boundaries.

---

## Methodology, Relationship Semantics & Honest Limitations

### Capacity & snapshot caveats

- Capacity uses the maintained estimated value when available, otherwise the announced range under repository rules. Records without usable capacity stay in count views and contribute `0 Mtpa` to capacity totals.
- Capture, transport, storage, and full-chain records can represent components of the same wider value chain; summed project-record capacity is an analytical indicator, **not** net deliverable capture or net geological storage capacity.
- The **2026 Global Project Landscape** reflects the current dataset snapshot—not projects all announced, built, or commissioned in 2026—and current status fields cannot reconstruct historical project status.

### Coordinate precision

Per [`public/data/quality.json`](public/data/quality.json): **`exact`: 200**, **`state`: 712**, **`country`: 198**. State- and country-level coordinates are visualization anchors and must not be treated as verified project sites.

### Facility-Policy Relationship Semantics

Most facility-policy associations provide jurisdictional context rather than verified project-specific legal applicability. Full specification: [Facility-Policy Relationship Model](docs/facility-policy-relationship-model.md) and [`public/data/schemas/relationship.schema.json`](public/data/schemas/relationship.schema.json).

| `link_type`          | Live count (`quality.json`) | Indicative role | Meaning                                                                                       |
| -------------------- | --------------------------: | --------------- | --------------------------------------------------------------------------------------------- |
| `country`            |         **4,282** (`89.2%`) | Context only    | Shared country (current confidence `0.3`); not proof of project-specific legal applicability  |
| `subnational_region` |                     **509** | Context only    | Matched state/province/region (current confidence `0.75`); geographic match, not legal ruling |
| `sector`             |                       **0** | Reserved        | Documented sector-scope match; none currently recorded in the published dataset               |
| `evidence`           |                      **10** | Direct evidence | Explicit, reviewed source connects policy and facility (`verified_project_evidence`: `10`)    |

`relationships.json` defines five nullable `relation_subtype` values for `link_type = "evidence"` only (`null` is enforced for geographic/sector links): `funded_awarded`, `shortlisted`, `contracted`, `permitted`, and `disclosed_use`. All 10 existing SQLite `evidence` links currently carry `relation_subtype: null` pending human signoff.

### Explicit Missing-Value Taxonomy

Project Passports (`project-passport.schema.json`) distinguish five explicit missing/uncertain states rather than collapsing gaps into blanks or zeros:

| State            | Meaning                                                                 |
| ---------------- | ----------------------------------------------------------------------- |
| `unknown`        | Value is not currently known from inspected sources                     |
| `not_applicable` | Field does not apply to this facility or project configuration          |
| `not_disclosed`  | Entity/source exists but does not publicly disclose the requested value |
| `conflict`       | Authoritative sources disagree on the value; discrepancy is documented  |
| `unverified`     | Candidate value or claim exists but has not passed human signoff        |

### Three Distinct Review Axes

- **Record review:** Maintainer checked the structured database record and metadata (`policies_reviewed: 124`, `policies_draft: 6`).
- **Anchor review:** Human verified an exact quote and UTF-16 offset inside a frozen source snapshot (`14` validated anchors across `12` packets).
- **Currentness:** Whether the law, rule, or tender remains in force _today_. Frozen snapshots remain explicitly marked `currentness: not_verified` (`source_currentness_verified: false`).

Additionally, bilingual record parity (`130/130` policies, `1,110/1,110` facilities, `65/65` countries) does not mean all analytical prose is translated: `299` of `649` policy analysis dimensions have source-bound Chinese translations, while `350` remain explicit English fallbacks (`17` EN policy files contain CJK characters strictly inside source citations, `0` in content body).

---

## Roadmap: Computational Policy Observatory (`post-v1.2` Research Track)

Beyond the active `v1.2 Research Release` queue, the repository outlines a long-term, **offline** research track ([`docs/ROADMAP.md` §6](docs/ROADMAP.md#6-long-term-research-track-post-v12-computational-policy-observatory)). Statistical modeling is **planned future work — not yet shipped**, and does not add a live analytics backend to the static site.

- **Core research question:** _"How do different configurations of policy instruments and institutional arrangements shape the deployment pathways of carbon capture, utilization and storage across jurisdictions?"_
- **Hypotheses:**
  - **H1:** Policy-mix coherence and institutional completeness explain deployment outcomes better than any single instrument's peak intensity.
  - **H2:** Equifinality — distinct political economies reach viable CCUS deployment via multiple institutional pathways rather than one optimal model.
  - **H3:** Policy credibility and risk-allocation mechanisms predict `Announced → FID` conversion better than nominal incentive strength (`$/tCO₂`).
- **Staged phases (`O0–O4`):** `O0` codebook & preregistration → `O1` CAPMF-CCUS + IG-lite coding (`v1.3`) → `O2` Gower distance, clustering & two-mode networks (`v1.3–v1.4`) → `O3` fsQCA mechanism tests (`v1.4`) → `O4` time-varying survival & hierarchical Bayesian models archived to Zenodo (`v1.5`).

---

## Development, Human-Reviewed AI-Assisted Governance & Citation

### Local Setup

```bash
git clone https://github.com/liuh886/ccus-policy-hub.git
cd ccus-policy-hub
pnpm install
pnpm gen
pnpm dev
```

### Verification & Production Build

```bash
pnpm gen
pnpm lint
pnpm test
pnpm astro check
pnpm manage:db:audit:deep:check
pnpm build
pnpm search:verify
pnpm links:verify
```

### Governed Content Workflow

```text
SQLite SSOT edit
  → deep audit & parity checks
  → deterministic export (Markdown, JSON, context bundles, evidence, passports)
  → Astro + Pagefind production build & release.json
  → consumer & link verification
  → human review & deploy
```

Authoritative changes belong in SQLite (`agent/ccus-ai-agent/db/ccus_master.sqlite`), not directly in generated `src/content/**/*.md` or `public/data/*.json`. Reverse synchronization from Markdown to SQLite is migration-only and requires explicit acknowledgement.

### Human-Reviewed AI-Assisted Maintenance

The repository uses model-agnostic AI copilots and coding agents strictly within a human-reviewed workflow:

- **Research & engineering copilots** assist with methodology checklists, schema design, documentation drafts, and review sheets.
- **Repository agents** implement scoped edits, tests, and CI triage across Astro, TypeScript, and the deterministic data pipeline.
- **Release gate:** Automated checks, negative tests, and maintainer signoff govern every evidence promotion, schema contract, and publication decision. Unattended LLM writes to SQLite are prohibited.

---

## Citation

If you use **CCUS Policy Hub** in research, policy analysis, or derivative datasets, please cite the archived Zenodo record:

> Liu, Z. **CCUS Policy Hub: Global Intelligence Infrastructure for Carbon Capture, Utilization, and Storage**. Zenodo. https://doi.org/10.5281/zenodo.21110615

```bibtex
@software{liu_ccus_policy_hub,
  author = {Liu, Zhihao},
  title = {CCUS Policy Hub: Global Intelligence Infrastructure for Carbon Capture, Utilization, and Storage},
  publisher = {Zenodo},
  doi = {10.5281/zenodo.21110615},
  url = {https://doi.org/10.5281/zenodo.21110615}
}
```

## License

Code is released under the [MIT License](LICENSE). Dataset records retain their original source attribution and should be reused with the methodology, provenance, and freshness limitations described above.

---

<div align="center">
  <p><a href="https://ko-fi.com/F1F7WYJ6B">☕ Support CCUS Policy Hub on Ko-fi</a></p>
  <sub>Built for the global climate and CCUS research community by <b>liuh886</b></sub>
</div>
