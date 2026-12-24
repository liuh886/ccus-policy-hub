# manifest — migrations/2026-12

## add-relation-subtype-column

- **purpose and date**: Add nullable `relation_subtype TEXT` column to `policy_facility_links` to distinguish evidentiary subtypes (`funded_awarded`, `shortlisted`, `contracted`, `permitted`, `disclosed_use`) on `link_type = 'evidence'` rows without fabricating or altering existing data; 2026-12-24.
- **source and target**: `agent/ccus-ai-agent/db/ccus_master.sqlite`
  - Pre-migration SHA-256: `A27B97452B5DE5ABCFA17C342EA22FC7A1A8BD14136ED35EEB84CA457ECA2316`
  - Post-migration SHA-256: `6BA792D63424ED3BD1656C3EDF248653A59D6311F7E4BD1B0EFB512FD3CAD129`
  - Target schema: `agent/ccus-ai-agent/db/schema.sql` (includes cross-column `CHECK (relation_subtype IS NULL OR (link_type = 'evidence' AND relation_subtype IN (...)))`).
- **design choice (ALTER TABLE vs table rebuild)**: Applied minimal idempotent `ALTER TABLE policy_facility_links ADD COLUMN relation_subtype TEXT` on the live database to avoid rewriting/rebuilding existing rows, indexes, or foreign-key relationships. Because SQLite `ALTER TABLE ADD COLUMN` cannot attach a cross-column `CHECK` constraint referencing `link_type`, the constraint is declared in `schema.sql` for fresh databases and enforced fail-closed in `scripts/apply-relationship-evidence.mjs`, `public/data/schemas/relationship.schema.json`, and `src/lib/relationshipTrust.mjs`.
- **input files**: None (pure nullable column addition; no row values assigned).
- **rows/tables affected**:
  - Table `policy_facility_links`: 1 column appended (`relation_subtype TEXT`).
  - Existing rows modified: `0` (all 4,801 rows preserved, including all 10 `evidence` rows with `relation_subtype = NULL` pending human signoff).
- **idempotency and re-run policy**: Checked `PRAGMA table_info(policy_facility_links)` before executing `ALTER TABLE`; skips cleanly if `relation_subtype` already exists. Executed as an inline locked transaction via `acquireDbLock()` + `atomicWriteDb()` with no leftover one-off `.mjs` script (per `migrations/README.md` convergence rule).
- **dry-run or comparison command**:
  - `node --test scripts/relationship-trust.test.mjs scripts/apply-relationship-evidence.test.mjs`
  - Verify `SELECT COUNT(*) FROM policy_facility_links WHERE relation_subtype IS NOT NULL` returns `0`.
- **backup and rollback procedure**:
  - Backup written to `C:\Users\ZOZN109\.codex\backups\ccus-policy-hub\a27b97452b5de5ab.sqlite`.
  - Rollback: restore the backup file over `agent/ccus-ai-agent/db/ccus_master.sqlite` (under `acquireDbLock()` + `atomicWriteDb()`) and revert Commit 1.
- **required post-migration audits and exports**:
  - `pnpm gen` (×2 byte-identical verification)
  - `pnpm test`
  - `pnpm lint`
  - `pnpm manage:db:audit:deep:check`
  - `pnpm manage:db:audit:policy-consistency`
  - `pnpm check:facilities-parity`
- **approval status**: Schema migration authorized under P2 roadmap (`B1`). All 10 existing `evidence` rows remain `relation_subtype = NULL` pending human signoff.
