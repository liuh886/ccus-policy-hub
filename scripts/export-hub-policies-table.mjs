#!/usr/bin/env node
/**
 * export-hub-policies-table.mjs
 *
 * Read-only, deterministic one-way export from `ccus_master.sqlite` to
 * `public/monograph/hub-policies-table.json`, consumed by
 * `214_CCS/_资料/build.py --publish-hub` to replace Table 04.
 *
 * Determinism contract:
 * - `generated_at` derives strictly from `getDatasetAsOf(db)` (no wall clock).
 * - Rows sort strictly by `p.country ASC, p.year DESC, p.id ASC`.
 * - Every cell is strictly a single-line string (null/undefined -> "").
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getDatasetAsOf, queryRows } from './lib/sqlite-query.mjs';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const DEFAULT_DB_PATH = path.join(
  REPO_ROOT,
  'agent',
  'ccus-ai-agent',
  'db',
  'ccus_master.sqlite'
);
export const HUB_POLICIES_FILENAME = 'hub-policies-table.json';
export const DEFAULT_HUB_POLICIES_PATH = path.join(
  REPO_ROOT,
  'public',
  'monograph',
  HUB_POLICIES_FILENAME
);
export const HUB_POLICIES_TABLE_NAME =
  '全球CCS政策与激励精确参数表（Policy Hub 同步快照）';
export const HUB_POLICIES_HEADER = Object.freeze([
  '政策ID',
  '国家/法域',
  '法案/政策名称',
  '年份',
  '类型',
  '核心机制与关键参数',
  '核验状态',
]);

const MAX_SUMMARY_FALLBACK_LENGTH = 220;

function cleanCell(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function truncateAtSentenceBoundary(
  text,
  maxLen = MAX_SUMMARY_FALLBACK_LENGTH
) {
  const cleaned = cleanCell(text);
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const boundaryIdx = Math.max(
    slice.lastIndexOf('。'),
    slice.lastIndexOf('；'),
    slice.lastIndexOf('. '),
    slice.lastIndexOf('; ')
  );
  if (boundaryIdx >= Math.floor(maxLen * 0.4)) {
    const keepEndChar =
      slice[boundaryIdx] === '。' || slice[boundaryIdx] === '；';
    return slice.slice(0, boundaryIdx + (keepEndChar ? 1 : 0)).trim();
  }
  const spaceIdx = slice.lastIndexOf(' ');
  if (spaceIdx >= Math.floor(maxLen * 0.6)) {
    return `${slice.slice(0, spaceIdx).trim()}…`;
  }
  return `${slice.trim()}…`;
}

function formatCountry(row) {
  const zh = cleanCell(row.country_zh);
  const en = cleanCell(row.country_en) || cleanCell(row.country);
  if (zh && en && zh !== en) return `${zh} (${en})`;
  return zh || en;
}

function formatSummary(row) {
  const scopeZh = cleanCell(row.scope_zh);
  if (scopeZh) return scopeZh;
  const descZh = cleanCell(row.desc_zh);
  if (descZh) return truncateAtSentenceBoundary(descZh);
  const scopeEn = cleanCell(row.scope_en);
  if (scopeEn) return scopeEn;
  const descEn = cleanCell(row.desc_en);
  if (descEn) return truncateAtSentenceBoundary(descEn);
  return '';
}

export function buildHubPoliciesTable(db) {
  const rawDb = typeof db?.prepare === 'function' ? db : db?.db;
  if (!rawDb) {
    throw new Error('SQLite database instance is required.');
  }

  const rows = queryRows(
    rawDb,
    `
    SELECT
      p.id,
      p.country,
      p.year,
      p.category,
      p.review_status,
      ci_zh.name AS country_zh,
      ci_en.name AS country_en,
      uc.zh AS category_zh,
      pi_zh.title AS title_zh,
      pi_zh.scope AS scope_zh,
      pi_zh.description AS desc_zh,
      pi_en.title AS title_en,
      pi_en.scope AS scope_en,
      pi_en.description AS desc_en
    FROM policies p
    LEFT JOIN country_i18n ci_zh
      ON ci_zh.country_id = p.country AND ci_zh.lang = 'zh'
    LEFT JOIN country_i18n ci_en
      ON ci_en.country_id = p.country AND ci_en.lang = 'en'
    LEFT JOIN ui_category uc
      ON uc.key = p.category
    LEFT JOIN policy_i18n pi_zh
      ON pi_zh.policy_id = p.id AND pi_zh.lang = 'zh'
    LEFT JOIN policy_i18n pi_en
      ON pi_en.policy_id = p.id AND pi_en.lang = 'en'
    ORDER BY p.country ASC, p.year DESC, p.id ASC
  `
  );

  const dataRows = rows.map((row) => [
    cleanCell(row.id),
    formatCountry(row),
    cleanCell(row.title_zh) || cleanCell(row.title_en) || cleanCell(row.id),
    row.year == null ? '' : String(row.year),
    cleanCell(row.category_zh) || cleanCell(row.category),
    formatSummary(row),
    cleanCell(row.review_status),
  ]);

  return {
    name: HUB_POLICIES_TABLE_NAME,
    generated_at: getDatasetAsOf(rawDb) ?? '',
    source: 'ccus_master.sqlite',
    rows: [[...HUB_POLICIES_HEADER], ...dataRows],
  };
}

export async function exportHubPoliciesTable({
  db: injectedDb = null,
  dbPath = DEFAULT_DB_PATH,
  outPath = DEFAULT_HUB_POLICIES_PATH,
} = {}) {
  let db = injectedDb;
  let ownsDb = false;

  if (!db) {
    if (!fs.existsSync(dbPath)) {
      throw new Error(`Database not found at: ${dbPath}`);
    }
    const { default: initSqlJs } = await import('sql.js');
    const SQL = await initSqlJs();
    db = new SQL.Database(new Uint8Array(fs.readFileSync(dbPath)));
    ownsDb = true;
  }

  try {
    const payload = buildHubPoliciesTable(db);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    return {
      outPath,
      payload,
      policyCount: payload.rows.length - 1,
    };
  } finally {
    if (ownsDb) {
      db.close();
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  exportHubPoliciesTable()
    .then(({ outPath, payload, policyCount }) => {
      console.log(
        `Exported hub-policies-table.json (${policyCount} policies, as of ${payload.generated_at}) -> ${path.relative(process.cwd(), outPath)}`
      );
    })
    .catch((error) => {
      console.error(`export-hub-policies-table failed: ${error.message}`);
      process.exitCode = 1;
    });
}
