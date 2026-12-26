# Project Passport Wave 1 & `relation_subtype` Human Review Sheet

Status: **signed off (Wave 1 recommended dispositions approved on `2026-12-26`)** (`reviewer: "Zhihao Liu"`, `reviewed_at: "2026-12-26"`).
Explicit user approval in chat on `2026-12-26`: `"按推荐即可"` in response to the structured review sheet checklist below.

Summary of applied SQLite changes (`scripts/data/patches/relationship-evidence-2026-12-wave1.json` via `scripts/apply-relationship-evidence.mjs --write`):

- Existing `evidence` links (`10`): **`8` updated** with signed-off `relation_subtype` (`302` also upgraded to Hafslund `2025-01-27`), **`2` deferred and kept `relation_subtype = NULL`** (`1184` / `ca-ccus-itc`, `201` / `norway-longship`).
- Promoted `country` -> `evidence` links (`3`): **`295`** (`no-storage-framework` = `permitted`, `norway-longship` = `funded_awarded`) and **`458`** (`us-45q-ira` = `disclosed_use`).
- Total SQLite `policy_facility_links` rows with `link_type = 'evidence'`: **`10` -> `13`** (`country` rows: `4,282` -> `4,279`; `subnational_region`: `509`; total unchanged at `4,801`).
- `us-obbba-45q-2025` on `458`: **note-only** (NO direct `policy_facility_links` row).

---

## 1. Wave 1 Project Passports (Signed Off `2026-12-26`)

| Facility ID | Project                                        | Country       |                                                         DB `direct_evidence[]` | Pending `unverified_direct_candidates[]` | Status & remaining open caveats                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------- | ---------------------------------------------- | ------------- | -----------------------------------------------------------------------------: | ---------------------------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `302`       | Hafslund Oslo Celsio                           | Norway        |             1 (`norway-longship`, `funded_awarded`, Hafslund `2025-01-27` URL) |                                        0 | Signed off (`Zhihao Liu`, `2026-12-26`). **NO** direct `no-storage-framework` or EU Innovation Fund award. `construction_started` remains `unknown` (`unverified`).                                                                                                                                                                                                                                                                                      |
| `295`       | Northern Lights Phase 1                        | Norway        | 2 (`no-storage-framework` = `permitted`, `norway-longship` = `funded_awarded`) |                                        0 | Signed off (`Zhihao Liu`, `2026-12-26`). **CEF €131m grant funds Phase 2 expansion (>5 Mtpa), NOT Phase 1 (`295`, 1.5 Mtpa).** Open reminders: `construction_started` = `unknown`; check `FOR-2025-05-27-870` amendment on `no-storage-framework`.                                                                                                                                                                                                       |
| `458`       | CF Industries blue ammonia Donaldsonville (LA) | United States |                                             1 (`us-45q-ira` = `disclosed_use`) |                                        0 | Signed off (`Zhihao Liu`, `2026-12-26`). `us-obbba-45q-2025` kept as risk-factor note only (no direct link). Open items preserved: (1) `EnLink Midstream` absent from FY2025 10-K (`value_chain.transport` = `conflict`); (2) interim EOR storage via ExxonMobil pending Rose CCS TX RRC permit; (3) DB coords are LA state centroid (`precision: "state"`); (4) Oct 2020 Donaldsonville item was green ammonia; (5) `construction_started` = `unknown`. |

Passport supplement source files:

- `scripts/data/passports/302.json`
- `scripts/data/passports/295.json`
- `scripts/data/passports/458.json`

Applied relationship evidence patch:

- `scripts/data/patches/relationship-evidence-2026-12-wave1.json`

Schema: `public/data/schemas/project-passport.schema.json` (`schema_version: "1.0.0"`).

---

## 2. `relation_subtype` Dispositions for the 10 Pre-Existing SQLite `evidence` Links

| `policy_id`                                        | `facility_id` | Final subtype    | Status       | Signoff note                                                                                                                                                                                                                                      |
| -------------------------------------------------- | ------------- | ---------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `denmark-ccfd`                                     | `1153`        | `contracted`     | **Updated**  | Danish Energy Agency (`2024-04-17`) reports binding NECCS fund contract (2026–2032, 968.5 DKK/t).                                                                                                                                                 |
| `eu-innovation-fund`                               | `1461`        | `funded_awarded` | **Updated**  | Vicat (`2026-03-30`) announces official award of EUR 149,998,000 Innovation Fund 2024 grant.                                                                                                                                                      |
| `eu-innovation-fund`                               | `557`         | `funded_awarded` | **Updated**  | CINEA factsheet `101132807` documents EUR 230,000,000 grant for GO4ZERO.                                                                                                                                                                          |
| `eu-innovation-fund`                               | `772`         | `funded_awarded` | **Updated**  | CINEA factsheet `101191516` documents EUR 225,000,000 grant for STARFISH Phase 1.                                                                                                                                                                 |
| `eu-innovation-fund`                               | `560`         | `contracted`     | **Updated**  | Heidelberg Materials (`2023-01-20`) reports official signing of EU Innovation Fund Grant Agreement (~EUR 190M).                                                                                                                                   |
| `norway-longship`                                  | `302`         | `funded_awarded` | **Updated**  | Upgraded `source_url` to Hafslund `2025-01-27` press release confirming signed state-support agreement and restart (see Section 1).                                                                                                               |
| `eu-innovation-fund`                               | `1012`        | `shortlisted`    | **Updated**  | GeZero selected for **Grant Agreement Preparation (GAP)** (`2023-07-13`), not yet signed grant award — mapped strictly to `shortlisted`. Verify later if a signed grant agreement is executed.                                                    |
| `uk-industrial-carbon-capture-business-model-2025` | `303`         | `shortlisted`    | **Updated**  | DESNZ/BEIS August 2022 Phase-2 shortlist proves `shortlisted` status; verify later if a signed ICC business-model contract / grant agreement is executed.                                                                                         |
| `ca-ccus-itc`                                      | `1184`        | `NULL`           | **Deferred** | Kept `NULL` untouched (updated_at remains `2026-11-21`): forward-looking "will benefit from" wording + prior `canada.ca` fetch timeout.                                                                                                           |
| `norway-longship`                                  | `201`         | `NULL`           | **Deferred** | Kept `NULL` untouched (updated_at remains `2026-11-21`): conservative hold — Heidelberg Materials (`2025-06-18`) inauguration PR only says "part of Longship" without quoting grant/contract terms; await direct Gassnova/state-support citation. |

---

## 3. Newly Promoted `evidence` Links (`country` -> `evidence`, `2026-12-26`)

| `policy_id`            | `facility_id` | Final subtype    | Primary source citation                                                                                                                                                |
| ---------------------- | ------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no-storage-framework` | `295`         | `permitted`      | `Meld. St. 33 (2019–2020)` PDF p. 76 (EL001 awarded `2019-01-11`).                                                                                                     |
| `norway-longship`      | `295`         | `funded_awarded` | Gassnova Nov 2020 Longship PDF (corroborated by Equinor `2024-09-26` / `2025-08-25` releases). CEF €131m grant funds Phase 2 expansion (>5 Mtpa), NOT Phase 1 (`295`). |
| `us-45q-ira`           | `458`         | `disclosed_use`  | CF Industries FY2025 Form 10-K (signed `2026-02-25`), `~$42M` Section 45Q tax credits earned in 2025.                                                                  |

---

## 4. Remaining Open Items & Hygiene Reminders

- **`no-storage-framework` (Lovdata)**: Check updated Norwegian CO2 storage regulation reference **`FOR-2025-05-27-870`** (effective **`2026-01-17`**) during the next policy metadata revision.
- **`cn-sd-eco-plan-14fym`**: Maintain URL/currentness hygiene check during the next policy audit pass.
- **Facility `1184` (`ca-ccus-itc`)**: Verify `canada.ca` URL availability and check for realized ITC claim disclosure before setting a subtype.
- **Facility `201` (`norway-longship`)**: Locate direct Gassnova/state-support agreement citation stating grant/contract terms before setting a subtype.
- **Facility `458` open items**: Resolve `EnLink Midstream` current transport operator, Rose CCS TX RRC permit status, exact Donaldsonville site coordinates, and `construction_started` date.
- **Facilities `302` & `295`**: Confirm exact `construction_started` dates from direct primary notices when available.
- **Consistency audit status**: `pnpm manage:db:audit:policy-consistency` now passes with `0` substantive mismatches (`34` CRLF/LF formatting-only equivalents ignored).

---

## 5. Human Signoff Checklist

- [x] Verify Wave 1 milestones, source URLs, and value-chain claims in `302.json`, `295.json`, and `458.json` (approved `"按推荐即可"`, `2026-12-26`).
- [x] Approve `relation_subtype` dispositions for the 10 existing SQLite `evidence` links (`8` updated, `2` deferred as `NULL`: `1184`, `201`).
- [x] Promote `295` (`no-storage-framework`, `norway-longship`) and `458` (`us-45q-ira`) via `scripts/apply-relationship-evidence.mjs --write` with `reviewer: "Zhihao Liu"`, `reviewed_at: "2026-12-26"`.
- [x] Keep `us-obbba-45q-2025` as a risk-factor note only on `458` (no direct `policy_facility_links` row).
- [ ] Resolve `458` open items: `EnLink Midstream` transport operator, Rose CCS TX RRC permit status, and exact Donaldsonville coordinates.
- [ ] Revisit deferred subtypes (`1184`, `201`), `1012`/`303` contract execution checks, `construction_started` dates (`302`, `295`, `458`), and `no-storage-framework` `FOR-2025-05-27-870`.
