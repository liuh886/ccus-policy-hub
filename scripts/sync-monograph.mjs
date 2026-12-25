#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveMonographUrl } from '../src/lib/monograph.ts';
import {
  HUB_POLICIES_FILENAME,
  HUB_POLICIES_HEADER,
} from './export-hub-policies-table.mjs';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const DEFAULT_UPSTREAM_HTML =
  process.env.CCS_MONOGRAPH_HTML ||
  'D:/Documents/zhihaol/200_Area/214_CCS/CCS知识手册.html';
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, 'public', 'monograph');
const HTML_FILENAME = 'ccs-handbook.html';
const MANIFEST_FILENAME = 'monograph-manifest.json';
const ENTRY_URL = `monograph/${HTML_FILENAME}`;

const REQUIRED_FIELDS = [
  'schema_version',
  'id',
  'title_zh',
  'title_en',
  'summary_zh',
  'summary_en',
  'version',
  'updated_at',
  'entry_url',
  'source_html_sha256',
  'stats',
  'quick_routes',
  'parts',
  'chapters',
];

const DEFAULT_PART_NAMES = [
  '第一篇 · 战略、源汇与商业组织',
  '第二篇 · 捕集、运输与资源化利用',
  '第三篇 · 地质封存与井筒海工',
  '第四篇 · 监测、风险、核查与 AI',
  '第五篇 · 政策、金融与社会许可',
  '第六篇 · 案例复盘与证据治理',
];

export { resolveMonographUrl };

export function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function parseMonographHtml(html) {
  const dataMatch = html.match(
    /const \{cover,ch,p,s,files,date(?:,[a-zA-Z0-9_,\s]*)?\}=(\{[\s\S]*?\});\s*\n/
  );
  if (!dataMatch) {
    throw new Error(
      'Unable to locate embedded {cover,ch,p,s,files,date} JSON payload in HTML'
    );
  }

  let data;
  try {
    data = JSON.parse(dataMatch[1]);
  } catch (err) {
    throw new Error(`Embedded monograph JSON is invalid: ${err.message}`);
  }

  if (
    !Array.isArray(data.ch) ||
    !data.p ||
    typeof data.p !== 'object' ||
    !Array.isArray(data.s)
  ) {
    throw new Error('Embedded monograph payload is missing ch, p, or s');
  }

  const tail = html.slice(dataMatch.index + dataMatch[0].length);
  const partsBlock = tail.match(/const PARTS=\[([\s\S]*?)\];/);
  const parts = [];
  if (partsBlock) {
    const partRe =
      /\{range:\[(\d+),(\d+)\],\s*code:'([^']+)',\s*name:'([^']+)'/g;
    for (const m of partsBlock[1].matchAll(partRe)) {
      parts.push({
        code: m[3],
        name: m[4],
        range: [Number(m[1]) + 1, Number(m[2]) + 1],
      });
    }
  }

  const chapterSectionSum = data.ch.reduce(
    (sum, item) => sum + (Array.isArray(item.list) ? item.list.length : 0),
    0
  );
  const sectionCount = Object.keys(data.p).length;
  const ledgerRows = data.s[0]?.rows
    ? Math.max(0, data.s[0].rows.length - 1)
    : 0;
  const projectRows = data.s[2]?.rows
    ? Math.max(0, data.s[2].rows.length - 1)
    : 0;
  const policyRows = data.s[3]?.rows
    ? Math.max(0, data.s[3].rows.length - 1)
    : 0;

  const stats = {
    chapters: data.ch.length,
    sections: sectionCount,
    parts: parts.length || 6,
    ledger_entries: ledgerRows,
    projects: projectRows,
    policies: policyRows,
  };

  const chapters = data.ch.map((item, idx) => ({
    number: idx + 1,
    id: `ch${String(idx + 1).padStart(2, '0')}`,
    deep_link: `${ENTRY_URL}#c${idx}`,
    title: String(item.name || ''),
    question: String(item.question || ''),
    summary: String(item.summary || ''),
    section_count: Array.isArray(item.list) ? item.list.length : 0,
    tables: Array.isArray(item.tables) ? item.tables.map(Number) : [],
  }));

  const validHashes = new Set(['home', 'data', 'audit']);
  for (let i = 0; i < data.ch.length; i += 1) {
    validHashes.add(`c${i}`);
  }
  for (let i = 0; i < data.s.length; i += 1) {
    validHashes.add(`t${i}`);
  }
  for (const key of Object.keys(data.p)) {
    validHashes.add(key);
  }

  return {
    date: String(data.date || ''),
    cover: data.cover || {},
    parts:
      parts.length > 0
        ? parts
        : DEFAULT_PART_NAMES.map((name, i) => ({
            code: `PART ${['I', 'II', 'III', 'IV', 'V', 'VI'][i]}`,
            name,
            range: [i * 3 + 1, Math.min(data.ch.length, i * 3 + 3)],
          })),
    stats,
    chapterSectionSum,
    ledgerDeclaredCount:
      typeof data.s[0]?.counts?.['台账条目'] === 'number'
        ? data.s[0].counts['台账条目']
        : null,
    chapters,
    validHashes,
  };
}

function validateRouteHref(href, label, validHashes, errors) {
  if (typeof href !== 'string' || !href.trim()) {
    errors.push(`${label} must be a non-empty string`);
    return;
  }
  if (/^https?:\/\//i.test(href) || href.startsWith('/')) {
    errors.push(
      `${label} "${href}" must be a site-base-relative path without a leading slash`
    );
    return;
  }
  const [pathPart, hashPart = ''] = href.split('#');
  if (pathPart !== ENTRY_URL) {
    errors.push(`${label} "${href}" must target "${ENTRY_URL}"`);
  }
  const baseHash = hashPart.split('~')[0].split('-')[0];
  if (hashPart && !validHashes.has(baseHash)) {
    errors.push(
      `${label} "${href}" targets unknown monograph hash "#${hashPart}" (expected #c0–#cN, #t0–#tM, #home, #data, #audit, or section id)`
    );
  }
}

export function validateHubPoliciesTable(hubPoliciesPath) {
  const errors = [];

  if (!fs.existsSync(hubPoliciesPath)) {
    return {
      ok: false,
      errors: [`Missing hub policies table: ${hubPoliciesPath}`],
      policyCount: null,
      generatedAt: null,
      source: null,
    };
  }

  let payload;
  try {
    payload = JSON.parse(fs.readFileSync(hubPoliciesPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      errors: [`Invalid JSON in ${hubPoliciesPath}: ${err.message}`],
      policyCount: null,
      generatedAt: null,
      source: null,
    };
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      ok: false,
      errors: [
        `hub-policies-table.json must be a JSON object: ${hubPoliciesPath}`,
      ],
      policyCount: null,
      generatedAt: null,
      source: null,
    };
  }

  if (typeof payload.name !== 'string' || !payload.name.trim()) {
    errors.push('hub-policies-table.json name must be a non-empty string');
  }

  if (!Array.isArray(payload.rows) || payload.rows.length < 2) {
    errors.push(
      'hub-policies-table.json rows must be an array with at least 2 rows (header + data)'
    );
    return {
      ok: false,
      errors,
      policyCount: null,
      generatedAt:
        typeof payload.generated_at === 'string' ? payload.generated_at : null,
      source: typeof payload.source === 'string' ? payload.source : null,
    };
  }

  const expectedCols = HUB_POLICIES_HEADER.length;
  const header = payload.rows[0];
  if (
    !Array.isArray(header) ||
    header.length !== expectedCols ||
    !HUB_POLICIES_HEADER.every((col, idx) => header[idx] === col)
  ) {
    errors.push(
      `hub-policies-table.json header must exactly match ${JSON.stringify(HUB_POLICIES_HEADER)}`
    );
  }

  const seenIds = new Set();
  payload.rows.forEach((row, rowIdx) => {
    if (!Array.isArray(row)) {
      errors.push(`hub-policies-table.json rows[${rowIdx}] must be an array`);
      return;
    }
    if (row.length !== expectedCols) {
      errors.push(
        `hub-policies-table.json rows[${rowIdx}] column count (${row.length}) must equal ${expectedCols}`
      );
    }
    row.forEach((cell, colIdx) => {
      if (typeof cell !== 'string') {
        errors.push(
          `hub-policies-table.json rows[${rowIdx}][${colIdx}] must be a string (got ${cell === null ? 'null' : typeof cell})`
        );
      }
    });
    if (rowIdx >= 1 && typeof row[0] === 'string') {
      const policyId = row[0].trim();
      if (!policyId) {
        errors.push(
          `hub-policies-table.json rows[${rowIdx}][0] policy ID must be non-empty`
        );
      } else if (seenIds.has(policyId)) {
        errors.push(
          `hub-policies-table.json duplicate policy ID "${policyId}" at rows[${rowIdx}]`
        );
      } else {
        seenIds.add(policyId);
      }
    }
  });

  return {
    ok: errors.length === 0,
    errors,
    policyCount: payload.rows.length - 1,
    generatedAt:
      typeof payload.generated_at === 'string' ? payload.generated_at : null,
    source: typeof payload.source === 'string' ? payload.source : null,
  };
}

export function validateMonograph({
  outDir = DEFAULT_OUT_DIR,
  htmlPath = path.join(outDir, HTML_FILENAME),
  manifestPath = path.join(outDir, MANIFEST_FILENAME),
  hubPoliciesPath = path.join(outDir, HUB_POLICIES_FILENAME),
  requireHubPolicies = false,
} = {}) {
  const errors = [];

  if (!fs.existsSync(htmlPath)) {
    return {
      ok: false,
      errors: [`Missing monograph HTML: ${htmlPath}`],
      stats: null,
      sha256: null,
    };
  }
  if (!fs.existsSync(manifestPath)) {
    return {
      ok: false,
      errors: [`Missing monograph manifest: ${manifestPath}`],
      stats: null,
      sha256: null,
    };
  }

  const htmlBuf = fs.readFileSync(htmlPath);
  const actualSha = sha256Hex(htmlBuf);
  const htmlText = htmlBuf.toString('utf8');

  let parsed;
  try {
    parsed = parseMonographHtml(htmlText);
  } catch (err) {
    return {
      ok: false,
      errors: [err.message],
      stats: null,
      sha256: actualSha,
    };
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      errors: [`Invalid JSON in ${manifestPath}: ${err.message}`],
      stats: parsed.stats,
      sha256: actualSha,
    };
  }

  for (const field of REQUIRED_FIELDS) {
    if (
      manifest[field] === undefined ||
      manifest[field] === null ||
      manifest[field] === ''
    ) {
      errors.push(`Missing required manifest field: ${field}`);
    }
  }

  if (
    typeof manifest.entry_url === 'string' &&
    manifest.entry_url !== ENTRY_URL
  ) {
    errors.push(
      `Manifest entry_url "${manifest.entry_url}" must equal "${ENTRY_URL}"`
    );
  }

  if (
    typeof manifest.source_html_sha256 === 'string' &&
    manifest.source_html_sha256.toLowerCase() !== actualSha
  ) {
    errors.push(
      `SHA-256 mismatch: manifest=${manifest.source_html_sha256} actual=${actualSha}`
    );
  }

  if (parsed.chapterSectionSum !== parsed.stats.sections) {
    errors.push(
      `HTML section count inconsistency: sum(ch.list)=${parsed.chapterSectionSum} vs Object.keys(p)=${parsed.stats.sections}`
    );
  }
  if (
    parsed.ledgerDeclaredCount !== null &&
    parsed.ledgerDeclaredCount !== parsed.stats.ledger_entries
  ) {
    errors.push(
      `HTML ledger count mismatch: counts=${parsed.ledgerDeclaredCount} vs rows-1=${parsed.stats.ledger_entries}`
    );
  }

  if (manifest.stats && typeof manifest.stats === 'object') {
    for (const [key, expected] of Object.entries(parsed.stats)) {
      if (manifest.stats[key] !== expected) {
        errors.push(
          `Stats mismatch for "${key}": manifest=${manifest.stats[key]} html=${expected}`
        );
      }
    }
  }

  if (!Array.isArray(manifest.quick_routes) || !manifest.quick_routes.length) {
    errors.push('Manifest quick_routes must be a non-empty array');
  } else {
    manifest.quick_routes.forEach((route, idx) => {
      if (!route?.label_zh || !route?.label_en) {
        errors.push(`quick_routes[${idx}] must define label_zh and label_en`);
      }
      validateRouteHref(
        route?.href,
        `quick_routes[${idx}].href`,
        parsed.validHashes,
        errors
      );
    });
  }

  if (
    !Array.isArray(manifest.parts) ||
    manifest.parts.length !== parsed.stats.parts
  ) {
    errors.push(
      `Manifest parts length (${Array.isArray(manifest.parts) ? manifest.parts.length : 'invalid'}) must match HTML (${parsed.stats.parts})`
    );
  }

  if (!Array.isArray(manifest.chapters)) {
    errors.push('Manifest chapters must be an array');
  } else {
    if (manifest.chapters.length !== parsed.stats.chapters) {
      errors.push(
        `Manifest chapters length (${manifest.chapters.length}) must match HTML (${parsed.stats.chapters})`
      );
    }

    const seenIds = new Set();
    const seenNumbers = new Set();
    manifest.chapters.forEach((ch, idx) => {
      const live = parsed.chapters[idx];
      if (!ch?.id || seenIds.has(ch.id)) {
        errors.push(`Duplicate or missing chapter id: "${ch?.id}"`);
      } else {
        seenIds.add(ch.id);
      }

      if (typeof ch?.number !== 'number' || seenNumbers.has(ch.number)) {
        errors.push(`Duplicate or invalid chapter number: "${ch?.number}"`);
      } else {
        seenNumbers.add(ch.number);
      }

      validateRouteHref(
        ch?.deep_link,
        `chapters[${idx}].deep_link`,
        parsed.validHashes,
        errors
      );

      if (live) {
        if (ch.number !== live.number) {
          errors.push(
            `chapters[${idx}].number mismatch: manifest=${ch.number} html=${live.number}`
          );
        }
        if (ch.title !== live.title) {
          errors.push(
            `chapters[${idx}].title mismatch: manifest="${ch.title}" html="${live.title}"`
          );
        }
        if (ch.section_count !== live.section_count) {
          errors.push(
            `chapters[${idx}].section_count mismatch: manifest=${ch.section_count} html=${live.section_count}`
          );
        }
        if (JSON.stringify(ch.tables) !== JSON.stringify(live.tables)) {
          errors.push(
            `chapters[${idx}].tables mismatch: manifest=${JSON.stringify(ch.tables)} html=${JSON.stringify(live.tables)}`
          );
        }
      }
    });
  }

  let hubPolicies = null;
  if (requireHubPolicies || fs.existsSync(hubPoliciesPath)) {
    const hubCheck = validateHubPoliciesTable(hubPoliciesPath);
    if (!hubCheck.ok) {
      errors.push(...hubCheck.errors);
    }
    hubPolicies = {
      policy_count: hubCheck.policyCount,
      generated_at: hubCheck.generatedAt,
      source: hubCheck.source,
    };
  }

  return {
    ok: errors.length === 0,
    errors,
    stats: parsed.stats,
    sha256: actualSha,
    date: parsed.date,
    hubPolicies,
  };
}

export function syncMonograph({
  upstreamPath = DEFAULT_UPSTREAM_HTML,
  outDir = DEFAULT_OUT_DIR,
} = {}) {
  if (!fs.existsSync(upstreamPath)) {
    throw new Error(`Upstream monograph HTML not found: ${upstreamPath}`);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const htmlDest = path.join(outDir, HTML_FILENAME);
  const manifestDest = path.join(outDir, MANIFEST_FILENAME);

  const htmlBuf = fs.readFileSync(upstreamPath);
  fs.writeFileSync(htmlDest, htmlBuf);
  const sha256 = sha256Hex(htmlBuf);
  const parsed = parseMonographHtml(htmlBuf.toString('utf8'));

  const existing = fs.existsSync(manifestDest)
    ? JSON.parse(fs.readFileSync(manifestDest, 'utf8'))
    : {};

  const existingChaptersByNum = new Map(
    (Array.isArray(existing.chapters) ? existing.chapters : []).map((ch) => [
      ch.number,
      ch,
    ])
  );

  const dateVersion = parsed.date || existing.version || '1.0.0';
  const updatedAt = parsed.date
    ? parsed.date.replace(/\./g, '-')
    : existing.updated_at || '';

  const manifest = {
    schema_version: existing.schema_version || '1.0',
    id: existing.id || 'ccs-monograph-workbench',
    title_zh:
      existing.title_zh || parsed.cover.title || 'CCS 知识手册（专著工作台）',
    title_en:
      existing.title_en ||
      'CCS Monograph Workbench: Full-Chain Technical, Policy & Financial Guide',
    summary_zh: existing.summary_zh || parsed.cover.summary || '',
    summary_en:
      existing.summary_en ||
      'System-level CCS/CCUS monograph workbench grounded in IPCC, NETL, Rackley, Ringrose, and ISO 27914 (2026) benchmarks—spanning shared hubs, capture-transport-storage engineering, dMRV & industrial AI, global policy, CCfD financing, and traceable evidence ledgers.',
    version: dateVersion,
    updated_at: updatedAt,
    entry_url: ENTRY_URL,
    source_html_sha256: sha256,
    stats: parsed.stats,
    quick_routes:
      Array.isArray(existing.quick_routes) && existing.quick_routes.length
        ? existing.quick_routes
        : [
            {
              label_zh: '全球法规与标准体系',
              label_en: 'Global Policy & Standards',
              href: `${ENTRY_URL}#c13`,
            },
            {
              label_zh: '成本、碳价与 CCfD 金融',
              label_en: 'Cost, Carbon Price & CCfD',
              href: `${ENTRY_URL}#c14`,
            },
            {
              label_zh: '集群枢纽与商业模式',
              label_en: 'Hubs & Business Models',
              href: `${ENTRY_URL}#c2`,
            },
            {
              label_zh: 'dMRV 与净封存核查',
              label_en: 'dMRV & Net Storage',
              href: `${ENTRY_URL}#c11`,
            },
          ],
    parts: parsed.parts,
    chapters: parsed.chapters.map((live) => {
      const prev = existingChaptersByNum.get(live.number);
      const keepCurated = prev && prev.title === live.title;
      return {
        number: live.number,
        id: live.id,
        deep_link: live.deep_link,
        title: live.title,
        question: keepCurated && prev.question ? prev.question : live.question,
        summary: keepCurated && prev.summary ? prev.summary : live.summary,
        section_count: live.section_count,
        tables: live.tables,
      };
    }),
  };

  fs.writeFileSync(
    manifestDest,
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8'
  );

  return {
    htmlDest,
    manifestDest,
    sha256,
    stats: parsed.stats,
    date: dateVersion,
  };
}

function getArg(args, flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  const checkMode = args.includes('--check');
  const outDir = path.resolve(getArg(args, '--out-dir') || DEFAULT_OUT_DIR);
  const upstreamPath = getArg(args, '--upstream') || DEFAULT_UPSTREAM_HTML;

  try {
    if (checkMode) {
      const result = validateMonograph({ outDir, requireHubPolicies: true });
      if (!result.ok) {
        console.error('[monograph:check] FAILED');
        for (const err of result.errors) {
          console.error(`  - ${err}`);
        }
        process.exit(1);
      }
      console.log(
        JSON.stringify({
          status: 'ok',
          sha256: result.sha256,
          stats: result.stats,
          date: result.date,
          hub_policies: result.hubPolicies,
        })
      );
    } else {
      const synced = syncMonograph({ upstreamPath, outDir });
      const check = validateMonograph({ outDir });
      if (!check.ok) {
        console.error('[monograph:sync] Post-sync validation failed:');
        for (const err of check.errors) {
          console.error(`  - ${err}`);
        }
        process.exit(1);
      }
      console.log(
        JSON.stringify({
          status: 'synced',
          sha256: synced.sha256,
          stats: synced.stats,
          date: synced.date,
        })
      );
    }
  } catch (err) {
    console.error(`[monograph] ${err.message}`);
    process.exit(1);
  }
}
