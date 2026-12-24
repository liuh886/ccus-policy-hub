#!/usr/bin/env node
/**
 * generate-quality-metrics.mjs
 *
 * Generates quality metrics from the SQLite SSOT database.
 * Outputs to src/data/quality_metrics.generated.json
 *
 * Usage:
 *   node scripts/generate-quality-metrics.mjs
 *   pnpm manage:db:quality:export
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import initSqlJs from 'sql.js';
import {
  summarizeRelationships,
  isVerifiedProjectEvidence,
} from '../src/lib/relationshipTrust.mjs';
import {
  queryScalar,
  queryRows,
  getDatasetAsOfIso,
  getVerificationFreshness,
} from './lib/sqlite-query.mjs';
import {
  loadFocusSet,
  validateFocusSetAgainstDb,
  buildTimeSemantics,
} from './lib/focus-set.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(
  __dirname,
  '../agent/ccus-ai-agent/db/ccus_master.sqlite'
);
const OUTPUT_PATH = path.join(
  __dirname,
  '../src/data/quality_metrics.generated.json'
);
const CONTENT_EN_POLICY_DIR = path.join(
  __dirname,
  '../src/content/policies/en'
);

async function generateMetrics({ db: injectedDb = null } = {}) {
  if (!injectedDb && !fs.existsSync(DB_PATH)) {
    throw new Error(`Database not found at: ${DB_PATH}`);
  }

  let db = injectedDb;
  if (!db) {
    const SQL = await initSqlJs();
    db = new SQL.Database(new Uint8Array(fs.readFileSync(DB_PATH)));
  }

  const metrics = {
    data_as_of: '1970-01-01T00:00:00.000Z',
    source_db_path: 'agent/ccus-ai-agent/db/ccus_master.sqlite',
    audit_status: {},
    verification_freshness: {},
    tiering: {},
    counts: {},
    quality_gaps: {},
    bilingual_parity: {},
    coordinate_precision: {},
    facility_policy_links: {},
    facility_news: {},
    content_localization: {},
  };

  try {
    // Deterministic timestamp derived from the database itself so that the
    // generated file only changes when governed data actually changes.
    metrics.data_as_of = getDatasetAsOfIso(db);
    metrics.verification_freshness = getVerificationFreshness(db);
    const focusSet = loadFocusSet();
    validateFocusSetAgainstDb(focusSet, db);

    // --- Total counts ---
    metrics.counts.policies = queryScalar(db, 'SELECT COUNT(*) FROM policies');
    metrics.counts.facilities = queryScalar(
      db,
      'SELECT COUNT(*) FROM facilities'
    );
    metrics.counts.country_profiles = queryScalar(
      db,
      'SELECT COUNT(*) FROM country_profiles'
    );

    // --- Review status ---
    metrics.counts.policies_reviewed = queryScalar(
      db,
      "SELECT COUNT(*) FROM policies WHERE review_status = 'verified'"
    );
    metrics.counts.policies_draft =
      metrics.counts.policies - metrics.counts.policies_reviewed;

    // --- Quality gaps: policies ---
    metrics.quality_gaps.policies_missing_source = queryScalar(
      db,
      "SELECT COUNT(*) FROM policies WHERE source IS NULL OR source = ''"
    );
    metrics.quality_gaps.policies_missing_url = queryScalar(
      db,
      "SELECT COUNT(*) FROM policies WHERE url IS NULL OR url = ''"
    );

    // --- Quality gaps: facilities ---
    metrics.quality_gaps.facilities_missing_estimated_capacity = queryScalar(
      db,
      'SELECT COUNT(*) FROM facilities WHERE estimated_capacity IS NULL OR estimated_capacity = 0'
    );

    // --- Coordinate precision distribution ---
    const precisionRows = queryRows(
      db,
      'SELECT precision, COUNT(*) as c FROM facilities GROUP BY precision'
    );
    for (const row of precisionRows) {
      const key = row.precision || 'missing';
      metrics.coordinate_precision[key] = row.c;
    }

    // --- Bilingual parity ---
    metrics.bilingual_parity = {
      policies_zh: queryScalar(
        db,
        "SELECT COUNT(*) FROM policy_i18n WHERE lang = 'zh'"
      ),
      policies_en: queryScalar(
        db,
        "SELECT COUNT(*) FROM policy_i18n WHERE lang = 'en'"
      ),
      facilities_zh: queryScalar(
        db,
        "SELECT COUNT(*) FROM facility_i18n WHERE lang = 'zh'"
      ),
      facilities_en: queryScalar(
        db,
        "SELECT COUNT(*) FROM facility_i18n WHERE lang = 'en'"
      ),
      countries_zh: queryScalar(
        db,
        "SELECT COUNT(*) FROM country_i18n WHERE lang = 'zh'"
      ),
      countries_en: queryScalar(
        db,
        "SELECT COUNT(*) FROM country_i18n WHERE lang = 'en'"
      ),
    };

    // --- Facility-policy links ---
    metrics.facility_policy_links.total = queryScalar(
      db,
      'SELECT COUNT(*) FROM policy_facility_links'
    );

    metrics.facility_policy_links = summarizeRelationships(
      queryRows(
        db,
        'SELECT link_type, review_status, evidence, source_url FROM policy_facility_links'
      )
    );

    // High-risk warning if most links are country-level
    if (metrics.facility_policy_links.total > 0) {
      const countryLevelPct =
        (metrics.facility_policy_links.country_level /
          metrics.facility_policy_links.total) *
        100;
      metrics.facility_policy_links.high_risk_warning = countryLevelPct > 80;
      metrics.facility_policy_links.country_level_pct =
        Math.round(countryLevelPct * 10) / 10;
    } else {
      metrics.facility_policy_links.high_risk_warning = false;
      metrics.facility_policy_links.country_level_pct = 0;
    }

    // --- Facility news / source coverage ---
    const hasNewsTable = queryRows(
      db,
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'facility_news'"
    ).length;
    if (hasNewsTable) {
      const news = metrics.facility_news;
      news.rows_total = queryScalar(db, 'SELECT COUNT(*) FROM facility_news');
      news.rows_with_title = queryScalar(
        db,
        "SELECT COUNT(*) FROM facility_news WHERE title IS NOT NULL AND title <> ''"
      );
      news.rows_with_date = queryScalar(
        db,
        "SELECT COUNT(*) FROM facility_news WHERE published_date IS NOT NULL AND published_date <> ''"
      );
      news.distinct_urls = queryScalar(
        db,
        'SELECT COUNT(DISTINCT url_normalized) FROM facility_news'
      );
      news.facilities_with_news = queryScalar(
        db,
        "SELECT COUNT(DISTINCT facility_id) FROM facility_news WHERE url <> ''"
      );
      news.facilities_with_titled_news = queryScalar(
        db,
        "SELECT COUNT(DISTINCT facility_id) FROM facility_news WHERE title IS NOT NULL AND title <> ''"
      );
      news.facilities_total = metrics.counts.facilities;
      news.by_tier = {};
      for (const row of queryRows(
        db,
        'SELECT tier, COUNT(*) AS n FROM facility_news GROUP BY tier'
      )) {
        news.by_tier[row.tier] = row.n;
      }
      news.by_origin = {};
      for (const row of queryRows(
        db,
        'SELECT origin, COUNT(*) AS n FROM facility_news GROUP BY origin'
      )) {
        news.by_origin[row.origin] = row.n;
      }
      if (news.rows_total > 0) {
        news.titled_pct =
          Math.round((news.rows_with_title / news.rows_total) * 1000) / 10;
      } else {
        news.titled_pct = 0;
      }
    }

    // --- Content localization (analysis-block localization backlog) ---
    // The published English policy files should read as English. The 2026-09
    // backlog tracks CJK fragments that survive into the en layer. Count them,
    // separating the native-language provenance `source` (publisher name, kept
    // in its original language by design) from localizable analytical content
    // (a genuine translation gap). Read the exported files so the metric
    // matches exactly what a reader sees on the published page.
    if (fs.existsSync(CONTENT_EN_POLICY_DIR)) {
      const cjk = /[\u4e00-\u9fff]/;
      let enFilesWithCjk = 0;
      let enFilesWithContentCjk = 0;
      for (const file of fs.readdirSync(CONTENT_EN_POLICY_DIR)) {
        if (!file.endsWith('.md')) continue;
        const raw = fs.readFileSync(
          path.join(CONTENT_EN_POLICY_DIR, file),
          'utf8'
        );
        if (!cjk.test(raw)) continue;
        enFilesWithCjk += 1;
        const frontmatter = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
        let contentHasCjk = true;
        if (frontmatter) {
          try {
            const { source: _source, ...rest } = JSON.parse(frontmatter[1]);
            contentHasCjk = cjk.test(JSON.stringify(rest));
          } catch {
            contentHasCjk = true;
          }
        }
        if (contentHasCjk) enFilesWithContentCjk += 1;
      }
      metrics.content_localization = {
        en_policy_files: metrics.counts.policies,
        en_files_with_cjk: enFilesWithCjk,
        en_files_with_content_cjk: enFilesWithContentCjk,
        en_files_source_cjk_only: enFilesWithCjk - enFilesWithContentCjk,
      };
    }

    // --- Audit status from db_meta ---
    const hasAnalysisLocales = queryRows(
      db,
      "SELECT name FROM sqlite_master WHERE name='policy_analysis_i18n'"
    ).length;
    metrics.content_localization.analysis_dimensions = queryScalar(
      db,
      'SELECT COUNT(*) FROM policy_analysis'
    );
    metrics.content_localization.zh_translated_dimensions = hasAnalysisLocales
      ? queryScalar(
          db,
          `SELECT COUNT(*) FROM policy_analysis_i18n t JOIN policy_analysis a USING(policy_id, dimension)
      WHERE t.lang='zh' AND t.source_evidence=a.evidence`
        )
      : 0;
    metrics.content_localization.zh_pending_dimensions =
      metrics.content_localization.analysis_dimensions -
      metrics.content_localization.zh_translated_dimensions;

    // --- Tiered curation (Focus Set vs Baseline) ---
    const dateBounds = (values) => {
      const present = values.filter(Boolean).sort();
      return present.length > 0
        ? [present[0], present[present.length - 1]]
        : [null, null];
    };

    const policyRows = queryRows(
      db,
      'SELECT id, review_status, pub_date, provenance_last_audit_date FROM policies ORDER BY id'
    );
    const analysisDimCounts = new Map(
      queryRows(
        db,
        'SELECT policy_id, COUNT(*) AS n FROM policy_analysis GROUP BY policy_id'
      ).map((row) => [row.policy_id, row.n])
    );
    const zhTranslatedCounts = new Map(
      (hasAnalysisLocales
        ? queryRows(
            db,
            `SELECT t.policy_id, COUNT(*) AS n
             FROM policy_analysis_i18n t
             JOIN policy_analysis a USING(policy_id, dimension)
             WHERE t.lang = 'zh' AND t.source_evidence = a.evidence
             GROUP BY t.policy_id`
          )
        : []
      ).map((row) => [row.policy_id, row.n])
    );

    const focusPolicies = policyRows.filter((row) =>
      focusSet.policyIdSet.has(row.id)
    );
    const focusPolicyTimes = focusPolicies.map((row) =>
      buildTimeSemantics({
        tier: 'focus_set',
        publishedAt: row.pub_date || null,
        lastVerifiedAt: row.provenance_last_audit_date || null,
        cadenceDays: focusSet.cadence_days.policy,
      })
    );
    const [policyEarliestVerified, policyLatestVerified] = dateBounds(
      focusPolicyTimes.map((t) => t.last_verified_at)
    );
    const [policyNextDueEarliest, policyNextDueLatest] = dateBounds(
      focusPolicyTimes.map((t) => t.next_review_due)
    );

    const facilityRows = queryRows(
      db,
      'SELECT id, provenance_last_audit_date FROM facilities ORDER BY id'
    );
    const linkRowsForEvidence = queryRows(
      db,
      'SELECT facility_id, link_type, review_status, evidence, source_url FROM policy_facility_links'
    );
    const focusFacilitiesWithEvidence = new Set();
    for (const row of linkRowsForEvidence) {
      const fid = String(row.facility_id);
      if (focusSet.facilityIdSet.has(fid) && isVerifiedProjectEvidence(row)) {
        focusFacilitiesWithEvidence.add(fid);
      }
    }

    const focusFacilities = facilityRows.filter((row) =>
      focusSet.facilityIdSet.has(String(row.id))
    );
    const focusFacilityTimes = focusFacilities.map((row) =>
      buildTimeSemantics({
        tier: 'focus_set',
        publishedAt: null,
        lastVerifiedAt: row.provenance_last_audit_date || null,
        cadenceDays: focusSet.cadence_days.facility,
      })
    );
    const [facilityEarliestVerified, facilityLatestVerified] = dateBounds(
      focusFacilityTimes.map((t) => t.last_verified_at)
    );
    const [facilityNextDueEarliest, facilityNextDueLatest] = dateBounds(
      focusFacilityTimes.map((t) => t.next_review_due)
    );

    metrics.tiering = {
      schema_version: focusSet.schema_version,
      cadence_days: {
        policy: focusSet.cadence_days.policy,
        facility: focusSet.cadence_days.facility,
      },
      policies: {
        focus_set: focusPolicies.length,
        baseline: policyRows.length - focusPolicies.length,
        focus_set_verified: focusPolicies.filter(
          (row) => row.review_status === 'verified'
        ).length,
        focus_set_missing_verified_date: focusPolicyTimes.filter(
          (t) => !t.last_verified_at
        ).length,
        focus_set_zh_complete: focusPolicies.filter(
          (row) =>
            (analysisDimCounts.get(row.id) ?? 0) === 5 &&
            (zhTranslatedCounts.get(row.id) ?? 0) === 5
        ).length,
        earliest_verified_at: policyEarliestVerified,
        latest_verified_at: policyLatestVerified,
        next_review_due_earliest: policyNextDueEarliest,
        next_review_due_latest: policyNextDueLatest,
      },
      facilities: {
        focus_set: focusFacilities.length,
        baseline: facilityRows.length - focusFacilities.length,
        focus_set_with_evidence_link: focusFacilitiesWithEvidence.size,
        reserved_slots: focusSet.reserved_slots.length,
        earliest_verified_at: facilityEarliestVerified,
        latest_verified_at: facilityLatestVerified,
        next_review_due_earliest: facilityNextDueEarliest,
        next_review_due_latest: facilityNextDueLatest,
      },
    };

    const metaRows = queryRows(db, 'SELECT key, value FROM db_meta');
    const metaMap = {};
    for (const row of metaRows) {
      metaMap[row.key] = row.value;
    }

    // audit_status deliberately exposes only the stable pass flag. The audit
    // date/summary are stamped with the wall clock (and CI revision) on every
    // governed run, so emitting them here would make this generated file
    // non-deterministic and break the CI projection diff gate. The authoritative
    // audit trail lives in db_meta and the governance reports.
    metrics.audit_status = {
      last_audit_pass: metaMap['last_audit_pass'] === 'true',
    };
  } finally {
    if (!injectedDb) db.close();
  }

  // Write output
  const outputDir = path.dirname(OUTPUT_PATH);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(metrics, null, 2) + '\n');
  console.log(`Quality metrics written to: ${OUTPUT_PATH}`);
  console.log(`  Policies: ${metrics.counts.policies}`);
  console.log(`  Facilities: ${metrics.counts.facilities}`);
  console.log(`  Country profiles: ${metrics.counts.country_profiles}`);
  console.log(
    `  Facility-policy links: ${metrics.facility_policy_links.total}`
  );
  console.log(`  Audit pass: ${metrics.audit_status.last_audit_pass}`);

  return metrics;
}

// Run if executed directly
if (process.argv[1] && process.argv[1].includes('generate-quality-metrics')) {
  generateMetrics().catch((err) => {
    console.error('Failed to generate quality metrics:', err.message);
    process.exitCode = 1;
  });
}

export { generateMetrics };
