# Project Passport Wave 1 & `relation_subtype` Human Review Sheet

Status: **draft — pending human signoff** (`reviewer: null`, `reviewed_at: null`).
Nothing in this sheet has been promoted to `verified` in SQLite or Passport outputs. All 10 existing SQLite `evidence` links remain `relation_subtype = NULL` until human approval.

> Signoff rule: Promote entries only after confirming primary-source text directly. Do not fabricate reviewer names or dates.

---

## 1. Wave 1 Project Passports (Draft Supplements)

| Facility ID | Project                                        | Country       |                          DB `direct_evidence[]` | Pending `unverified_direct_candidates[]` | Key caveats / open checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------- | ---------------------------------------------- | ------------- | ----------------------------------------------: | ---------------------------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `302`       | Hafslund Oslo Celsio                           | Norway        | 1 (`norway-longship`, `relation_subtype: null`) |             1 (`propose_source_upgrade`) | Propose upgrading `norway-longship` `source_url` to Hafslund `2025-01-27` (`https://www.hafslund.no/no/om-oss/presse/karbonfangst-i-oslo-realiseres`), subtype `funded_awarded` (alt: `contracted`). **NO** direct `no-storage-framework` or EU Innovation Fund award. `construction_started` = `unknown`.                                                                                                                                                                                             |
| `295`       | Northern Lights Phase 1                        | Norway        |                                               0 |               2 (`propose_new_evidence`) | Propose `no-storage-framework` (`permitted`, EL001 `2019-01-11`, `Meld. St. 33 (2019–2020)` PDF p. 76) and `norway-longship` (`funded_awarded`, alt: `contracted`, Gassnova Nov 2020 PDF + Equinor `2024-09-26` / `2025-08-25`). **CEF €131m grant funds Phase 2 expansion (>5 Mtpa), NOT Phase 1 (`295`, 1.5 Mtpa).** `construction_started` = `unknown`.                                                                                                                                             |
| `458`       | CF Industries blue ammonia Donaldsonville (LA) | United States |                                               0 |               1 (`propose_new_evidence`) | Propose `us-45q-ira` (`disclosed_use`, CF Industries FY2025 Form 10-K signed `2026-02-25`, `~$42M` Section 45Q Tax Credits earned in 2025). `us-obbba-45q-2025` is risk-factor context only (decision pending). Verify: (1) `EnLink Midstream` absent from FY2025 10-K; (2) interim EOR storage via ExxonMobil pending Rose CCS TX RRC permit; (3) DB coords are LA state centroid (`precision: "state"`); (4) Oct 2020 Donaldsonville item was green ammonia; (5) `construction_started` = `unknown`. |

Draft source files:

- `scripts/data/passports/302.json`
- `scripts/data/passports/295.json`
- `scripts/data/passports/458.json`

Schema: `public/data/schemas/project-passport.schema.json` (`schema_version: "1.0.0"`).

---

## 2. Proposed `relation_subtype` Review for All 10 Existing SQLite `evidence` Links

Current DB state: **all 10 rows have `relation_subtype = NULL`**.

| `policy_id`                                        | `facility_id` | Proposed subtype | Alt subtype      | Flag       | Review note                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ------------- | ---------------- | ---------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ca-ccus-itc`                                      | `1184`        | `disclosed_use`  | `null`           | **HIGH**   | Planned vs realized tax credit: Finance Canada release (`2024-07-11`) states partnership "was made possible by and will benefit from" CCUS ITC (forward-looking, not realized claim). `canada.ca` URL also experienced fetch timeout — verify availability before promoting. |
| `denmark-ccfd`                                     | `1153`        | `contracted`     | `funded_awarded` | Low        | Danish Energy Agency (`2024-04-17`) reports binding NECCS fund contract (2026–2032, 968.5 DKK/t).                                                                                                                                                                            |
| `eu-innovation-fund`                               | `1012`        | `shortlisted`    | `null`           | **HIGH**   | GeZero selected for **Grant Agreement Preparation (GAP)** (`2023-07-13`), not yet signed grant award — map strictly to `shortlisted` (verify whether a signed grant agreement exists now).                                                                                   |
| `eu-innovation-fund`                               | `1461`        | `funded_awarded` | `contracted`     | Low        | Vicat (`2026-03-30`) announces official award of EUR 149,998,000 Innovation Fund 2024 grant.                                                                                                                                                                                 |
| `eu-innovation-fund`                               | `557`         | `funded_awarded` | `null`           | Low        | CINEA factsheet `101132807` documents EUR 230,000,000 grant for GO4ZERO.                                                                                                                                                                                                     |
| `eu-innovation-fund`                               | `560`         | `contracted`     | `funded_awarded` | Medium     | Heidelberg Materials (`2023-01-20`) reports official signing of EU Innovation Fund Grant Agreement (~EUR 190M). Confirm convention (`contracted` vs `funded_awarded`) for signed grants.                                                                                     |
| `eu-innovation-fund`                               | `772`         | `funded_awarded` | `null`           | Low        | CINEA factsheet `101191516` documents EUR 225,000,000 grant for STARFISH Phase 1.                                                                                                                                                                                            |
| `norway-longship`                                  | `201`         | `funded_awarded` | `contracted`     | **MEDIUM** | Text gap: Heidelberg Materials (`2025-06-18`) inauguration PR states facility is "part of Longship" without quoting grant/contract terms directly — cross-check Gassnova Nov 2020 PDF or state-support agreement.                                                            |
| `norway-longship`                                  | `302`         | `funded_awarded` | `contracted`     | Medium     | Proposed upgrade of `source_url` to Hafslund `2025-01-27` press release confirming signed state-support agreement and restart (see Section 1).                                                                                                                               |
| `uk-industrial-carbon-capture-business-model-2025` | `303`         | `shortlisted`    | `contracted`     | **HIGH**   | Shortlist vs under construction: DESNZ/BEIS August 2022 Phase-2 shortlist proves `shortlisted` status; verify whether a signed ICC business-model contract / grant agreement has since been executed before changing subtype.                                                |

---

## 3. Concurrent Policy & Hygiene Reminders (Out of Scope for P2 Commits)

- **`no-storage-framework` (Lovdata)**: Check updated Norwegian CO2 storage regulation reference **`FOR-2025-05-27-870`** (effective **`2026-01-17`**) before linking `295` or revising policy metadata.
- **`cn-sd-eco-plan-14fym`**: Maintain URL/currentness hygiene check during the next policy audit pass.
- **Pre-existing consistency audit drift (`9538e981`)**: `scripts/audit-policy-artifact-consistency.mjs` flags 130 `public-json` mismatches solely because Focus Set fields (`curation_tier`, `published_at`, `last_verified_at`, `next_review_due`, `valid_from`, `valid_to`) added in `9538e981` are not yet modeled in `expectedPublicPolicy()`. Reconcile in a dedicated follow-up commit.

---

## 4. Human Signoff Checklist

- [ ] Verify Wave 1 milestones, source URLs, and value-chain claims in `302.json`, `295.json`, and `458.json`.
- [ ] Approve or modify `relation_subtype` proposals for the 10 existing SQLite `evidence` links (pay special attention to `201`, `1184`, `1012`, `303`).
- [ ] Decide whether to promote `295` (`no-storage-framework`, `norway-longship`) and `458` (`us-45q-ira`) via `scripts/apply-relationship-evidence.mjs --write` with real `reviewer` and `reviewed_at`.
- [ ] Decide whether `us-obbba-45q-2025` warrants a policy-risk link or remains note-only on `458`.
- [ ] Resolve `458` open items: `EnLink Midstream` transport operator, Rose CCS TX RRC permit status, and exact Donaldsonville coordinates.
