#!/usr/bin/env node
/**
 * generate-project-passports.mjs
 *
 * Builds deterministic, schema-validated Project Passports for Focus Set
 * facilities from SQLite SSOT + curated draft supplements under
 * `scripts/data/passports/*.json`.
 *
 * Strict anti-leakage contract:
 * - Only SQLite `policy_facility_links` passing `isVerifiedProjectEvidence()`
 *   enter `typed_policy_links.direct_evidence[]`.
 * - Supplement candidate policy links must remain `unverified` or `draft` with
 *   `reviewer: null` and `reviewed_at: null`, and stay in
 *   `unverified_direct_candidates[]`.
 * - Geographic matches (`country`, `subnational_region`, `sector`) enter
 *   `geographic_context[]` with `context_disclaimer: "jurisdictional_context_only"`.
 * - Zero wall-clock timestamps; deterministic ordering and SHA-256 index.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import initSqlJs from 'sql.js';
import {
  isVerifiedProjectEvidence,
  RELATION_SUBTYPES,
} from '../src/lib/relationshipTrust.mjs';
import { sha256 } from './lib/crypto-utils.mjs';
import { buildTimeSemantics, loadFocusSet } from './lib/focus-set.mjs';
import { pruneStaleFiles } from './lib/publish-clean.mjs';
import { getDatasetAsOfIso, queryRows } from './lib/sqlite-query.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DB_PATH = path.join(
  __dirname,
  '../agent/ccus-ai-agent/db/ccus_master.sqlite'
);
export const DEFAULT_SUPPLEMENTS_DIR = path.join(__dirname, 'data/passports');
export const DEFAULT_OUTPUT_DIR = path.join(
  __dirname,
  '../public/data/passports'
);
export const DEFAULT_SCHEMA_PATH = path.join(
  __dirname,
  '../public/data/schemas/project-passport.schema.json'
);

const MISSING_STATES = new Set([
  'unknown',
  'not_applicable',
  'not_disclosed',
  'conflict',
  'unverified',
]);
const FIELD_STATES = new Set([
  ...MISSING_STATES,
  'verified',
  'recorded_unverified',
]);
const VALUE_CHAIN_KEYS = [
  'demand_source',
  'power_or_feedstock',
  'capture',
  'transport',
  'storage_or_use',
  'cross_border',
];
const DATE_PRECISIONS = new Set([
  'day',
  'month',
  'quarter',
  'year',
  'season',
  'unknown',
]);
const SOURCE_TIERS = new Set([
  'official',
  'press_release',
  'media',
  'reference',
]);
const EVIDENCE_LEVELS = new Set([
  'record_summary',
  'primary_source',
  'secondary_report',
]);
const REVIEW_STATUSES = new Set(['verified', 'unverified', 'draft']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SUBTYPE_SET = new Set(RELATION_SUBTYPES);

export class PassportError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function assertHttpUrl(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new PassportError('INVALID_URL', `${label} must be a non-empty URL.`);
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new PassportError(
      'INVALID_URL',
      `${label} is not a valid URL: ${value}`
    );
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
    throw new PassportError(
      'INVALID_URL',
      `${label} must use http:// or https://: ${value}`
    );
  }
  return value;
}

function pickLocalized(value, lang) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value[lang] ?? value.en ?? value.zh ?? null;
  }
  return String(value);
}

function assertValidReviewerGate(obj, label) {
  if (!REVIEW_STATUSES.has(obj.review_status)) {
    throw new PassportError(
      'INVALID_REVIEW_STATUS',
      `${label}.review_status must be one of verified|unverified|draft.`
    );
  }
  if (obj.review_status === 'verified') {
    if (
      typeof obj.reviewer !== 'string' ||
      obj.reviewer.trim().length === 0 ||
      typeof obj.reviewed_at !== 'string' ||
      !ISO_DATE_RE.test(obj.reviewed_at)
    ) {
      throw new PassportError(
        'UNREVIEWED_VERIFIED_CLAIM',
        `${label} cannot be marked verified without non-empty reviewer and YYYY-MM-DD reviewed_at.`
      );
    }
  } else if (obj.reviewer != null || obj.reviewed_at != null) {
    throw new PassportError(
      'INVALID_REVIEW_METADATA',
      `${label} with review_status=${obj.review_status} must have reviewer=null and reviewed_at=null.`
    );
  }
}

export function validatePassportSupplement(
  supplement,
  { knownFacilityIds, knownPolicyIds }
) {
  if (
    !supplement ||
    typeof supplement !== 'object' ||
    Array.isArray(supplement)
  ) {
    throw new PassportError(
      'INVALID_SUPPLEMENT',
      'Passport supplement must be a JSON object.'
    );
  }
  if (supplement.schema_version !== '1.0.0') {
    throw new PassportError(
      'INVALID_SUPPLEMENT',
      `Unsupported supplement schema_version: ${JSON.stringify(supplement.schema_version)}`
    );
  }
  if ('direct_evidence' in supplement) {
    throw new PassportError(
      'DIRECT_EVIDENCE_INJECTION',
      'Supplements cannot inject direct_evidence[]; verified links must come strictly from SQLite.'
    );
  }
  const fid = String(supplement.facility_id ?? '');
  if (!knownFacilityIds.has(fid)) {
    throw new PassportError(
      'UNKNOWN_FACILITY',
      `Supplement references unknown facility_id: ${fid}`
    );
  }

  const sourceMap = new Map();
  if (!Array.isArray(supplement.sources)) {
    throw new PassportError(
      'INVALID_SUPPLEMENT',
      `Supplement ${fid}: sources must be an array.`
    );
  }
  for (const [idx, src] of supplement.sources.entries()) {
    const label = `Supplement ${fid} sources[${idx}]`;
    if (!src || typeof src.id !== 'string' || !src.id.trim()) {
      throw new PassportError('INVALID_SOURCE', `${label}.id is required.`);
    }
    if (sourceMap.has(src.id)) {
      throw new PassportError(
        'DUPLICATE_SOURCE_ID',
        `${label}.id duplicates ${src.id}.`
      );
    }
    assertHttpUrl(src.url, `${label}.url`);
    if (!SOURCE_TIERS.has(src.tier)) {
      throw new PassportError(
        'INVALID_SOURCE',
        `${label}.tier is invalid: ${src.tier}`
      );
    }
    if (!EVIDENCE_LEVELS.has(src.evidence_level)) {
      throw new PassportError(
        'INVALID_SOURCE',
        `${label}.evidence_level is invalid: ${src.evidence_level}`
      );
    }
    if (!REVIEW_STATUSES.has(src.review_status)) {
      throw new PassportError(
        'INVALID_REVIEW_STATUS',
        `${label}.review_status is invalid: ${src.review_status}`
      );
    }
    sourceMap.set(src.id, src);
  }

  if (!supplement.value_chain || typeof supplement.value_chain !== 'object') {
    throw new PassportError(
      'INVALID_SUPPLEMENT',
      `Supplement ${fid}: value_chain object is required.`
    );
  }
  for (const key of VALUE_CHAIN_KEYS) {
    const slot = supplement.value_chain[key];
    if (!slot || typeof slot !== 'object') {
      throw new PassportError(
        'INVALID_VALUE_CHAIN',
        `Supplement ${fid}: missing value_chain.${key}.`
      );
    }
    if (!FIELD_STATES.has(slot.state)) {
      throw new PassportError(
        'INVALID_MISSING_STATE',
        `Supplement ${fid} value_chain.${key}.state is invalid: ${slot.state}`
      );
    }
    if (slot.source_ref != null && !sourceMap.has(slot.source_ref)) {
      throw new PassportError(
        'UNKNOWN_SOURCE_REF',
        `Supplement ${fid} value_chain.${key}.source_ref not found in sources: ${slot.source_ref}`
      );
    }
  }

  const candidates = supplement.unverified_direct_candidates ?? [];
  if (!Array.isArray(candidates)) {
    throw new PassportError(
      'INVALID_SUPPLEMENT',
      `Supplement ${fid}: unverified_direct_candidates must be an array.`
    );
  }
  for (const [idx, cand] of candidates.entries()) {
    const label = `Supplement ${fid} unverified_direct_candidates[${idx}]`;
    if (!knownPolicyIds.has(cand.policy_id)) {
      throw new PassportError(
        'UNKNOWN_POLICY',
        `${label} references unknown policy_id: ${cand.policy_id}`
      );
    }
    if (cand.link_type !== undefined && cand.link_type !== 'evidence') {
      throw new PassportError(
        'GEOGRAPHIC_AS_DIRECT',
        `${label} cannot declare non-evidence link_type: ${cand.link_type}`
      );
    }
    if (cand.review_status === 'verified') {
      throw new PassportError(
        'CANDIDATE_MARKED_VERIFIED',
        `${label} cannot have review_status='verified'; promote via SQLite apply-relationship-evidence.mjs.`
      );
    }
    assertValidReviewerGate(cand, label);
    if (
      cand.proposed_relation_subtype != null &&
      !SUBTYPE_SET.has(cand.proposed_relation_subtype)
    ) {
      throw new PassportError(
        'INVALID_SUBTYPE',
        `${label}.proposed_relation_subtype is invalid: ${cand.proposed_relation_subtype}`
      );
    }
    if (
      cand.alternative_relation_subtype != null &&
      !SUBTYPE_SET.has(cand.alternative_relation_subtype)
    ) {
      throw new PassportError(
        'INVALID_SUBTYPE',
        `${label}.alternative_relation_subtype is invalid: ${cand.alternative_relation_subtype}`
      );
    }
    if (!sourceMap.has(cand.source_ref)) {
      throw new PassportError(
        'UNKNOWN_SOURCE_REF',
        `${label}.source_ref not found in sources: ${cand.source_ref}`
      );
    }
    if (
      !['propose_new_evidence', 'propose_source_upgrade'].includes(cand.action)
    ) {
      throw new PassportError(
        'INVALID_CANDIDATE_ACTION',
        `${label}.action is invalid: ${cand.action}`
      );
    }
  }

  const timeline = supplement.timeline ?? [];
  if (!Array.isArray(timeline)) {
    throw new PassportError(
      'INVALID_SUPPLEMENT',
      `Supplement ${fid}: timeline must be an array.`
    );
  }
  for (const [idx, item] of timeline.entries()) {
    const label = `Supplement ${fid} timeline[${idx}]`;
    if (!item || typeof item.stage !== 'string' || !item.stage.trim()) {
      throw new PassportError(
        'INVALID_TIMELINE',
        `${label}.stage is required.`
      );
    }
    if (!DATE_PRECISIONS.has(item.date_precision)) {
      throw new PassportError(
        'INVALID_DATE_PRECISION',
        `${label}.date_precision is invalid: ${item.date_precision}`
      );
    }
    if (item.source_ref != null && !sourceMap.has(item.source_ref)) {
      throw new PassportError(
        'UNKNOWN_SOURCE_REF',
        `${label}.source_ref not found in sources: ${item.source_ref}`
      );
    }
    assertValidReviewerGate(item, label);
  }

  for (const [idx, missing] of (supplement.missing_fields ?? []).entries()) {
    if (!MISSING_STATES.has(missing.state)) {
      throw new PassportError(
        'INVALID_MISSING_STATE',
        `Supplement ${fid} missing_fields[${idx}].state is invalid: ${missing.state}`
      );
    }
  }

  return sourceMap;
}

export function loadPassportSupplements(
  supplementsDir = DEFAULT_SUPPLEMENTS_DIR
) {
  const map = new Map();
  if (!fs.existsSync(supplementsDir)) return map;
  const files = fs
    .readdirSync(supplementsDir)
    .filter((name) => name.endsWith('.json'))
    .sort();
  for (const file of files) {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(supplementsDir, file), 'utf8')
    );
    const fid = String(parsed.facility_id ?? '');
    if (map.has(fid)) {
      throw new PassportError(
        'DUPLICATE_SUPPLEMENT',
        `Duplicate passport supplement for facility_id: ${fid}`
      );
    }
    map.set(fid, parsed);
  }
  return map;
}

function createSchemaValidator(schemaPath = DEFAULT_SCHEMA_PATH) {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  return (passport, label) => {
    if (!validate(passport)) {
      throw new PassportError(
        'SCHEMA_VIOLATION',
        `Passport ${label} failed schema validation: ${ajv.errorsText(validate.errors)}`
      );
    }
  };
}

function numericDeploymentField(val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return { value: val, state: 'recorded_unverified' };
  }
  return { value: null, state: 'not_disclosed' };
}

function stringDeploymentField(val) {
  if (typeof val === 'string' && val.trim().length > 0) {
    return { value: val.trim(), state: 'recorded_unverified' };
  }
  return { value: null, state: 'not_disclosed' };
}

function buildBaselineTimeline(i18n, lang) {
  const labels = {
    announcement: { en: 'Announcement', zh: '首次公开' },
    fid: { en: 'Final investment decision (FID)', zh: '最终投资决策 (FID)' },
    operation: { en: 'Operation', zh: '投运/计划投运' },
    suspension_date: { en: 'Suspension date', zh: '暂停日期' },
  };
  const entries = [];
  for (const field of ['announcement', 'fid', 'operation', 'suspension_date']) {
    const raw = i18n?.[field];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const trimmed = raw.trim();
    const precision = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? 'day'
      : /^\d{4}-\d{2}$/.test(trimmed)
        ? 'month'
        : /^\d{4}$/.test(trimmed)
          ? 'year'
          : 'unknown';
    entries.push({
      stage: field === 'suspension_date' ? 'suspended' : field,
      label: labels[field][lang],
      date: trimmed,
      date_precision: precision,
      summary: null,
      source_ref: null,
      locator: `sqlite:facility_i18n.${field}`,
      quote_excerpt: null,
      review_status: 'unverified',
      reviewer: null,
      reviewed_at: null,
    });
  }
  return entries;
}

export function buildProjectPassport({
  db,
  focusSet,
  facilityId,
  lang,
  supplement,
  dataAsOf,
  sourceDbSha256,
  policyTitlesByLang,
  countryProfileIds,
  knownFacilityIds,
  knownPolicyIds,
}) {
  const fid = String(facilityId);
  const focusEntry = focusSet.facilities.find((f) => String(f.id) === fid);
  if (!focusEntry) {
    throw new PassportError(
      'NOT_IN_FOCUS_SET',
      `Facility ${fid} is not listed in focus-set.json.`
    );
  }
  const facilityRow = queryRows(
    db,
    `SELECT id, country, status, review_status, announced_capacity_min,
            announced_capacity_max, announced_capacity_raw, estimated_capacity,
            lat, lng, precision, investment_scale, provenance_last_audit_date
     FROM facilities WHERE id=?`,
    [fid]
  )[0];
  if (!facilityRow) {
    throw new PassportError(
      'UNKNOWN_FACILITY',
      `Facility ${fid} does not exist in SQLite.`
    );
  }

  const i18nRows = queryRows(
    db,
    `SELECT lang, name, region, type, phase, sector, fate_of_carbon, hub,
            operator, capture_technology, storage_type, announcement, fid,
            operation, suspension_date
     FROM facility_i18n WHERE facility_id=?`,
    [fid]
  );
  const i18n =
    i18nRows.find((r) => r.lang === lang) ||
    i18nRows.find((r) => r.lang === 'en') ||
    {};

  const partners = queryRows(
    db,
    `SELECT partner FROM facility_partners
     WHERE facility_id=? AND lang=? ORDER BY order_index`,
    [fid, lang]
  ).map((r) => r.partner);

  const newsRows = queryRows(
    db,
    `SELECT url, title, publisher, published_date, tier
     FROM facility_news WHERE facility_id=? AND lang=? ORDER BY order_index`,
    [fid, lang]
  );
  const newsSummary = {
    total: newsRows.length,
    titled: newsRows.filter((r) => Boolean(r.title?.trim())).length,
    dated: newsRows.filter((r) => Boolean(r.published_date?.trim())).length,
    official: newsRows.filter((r) => r.tier === 'official').length,
    press_release: newsRows.filter((r) => r.tier === 'press_release').length,
  };

  const hasRelationSubtype = queryRows(
    db,
    'PRAGMA table_info(policy_facility_links)'
  ).some((col) => col.name === 'relation_subtype');
  const dbLinks = queryRows(
    db,
    `SELECT policy_id, facility_id, link_type${hasRelationSubtype ? ', relation_subtype' : ''}, confidence, evidence, source_url, review_status
     FROM policy_facility_links
     WHERE facility_id=?
     ORDER BY policy_id`,
    [fid]
  );

  const sourceMap = supplement
    ? validatePassportSupplement(supplement, {
        knownFacilityIds,
        knownPolicyIds,
      })
    : new Map();

  const policyTitle = (pid) =>
    policyTitlesByLang.get(lang)?.get(pid) ||
    policyTitlesByLang.get('en')?.get(pid) ||
    pid;

  // Strict anti-leakage partitioning
  const direct_evidence = [];
  const geographic_context = [];
  for (const row of dbLinks) {
    if (isVerifiedProjectEvidence(row)) {
      direct_evidence.push({
        policy_id: row.policy_id,
        policy_title: policyTitle(row.policy_id),
        link_type: 'evidence',
        relation_subtype: row.relation_subtype ?? null,
        confidence: row.confidence ?? null,
        evidence: row.evidence.trim(),
        source_url: assertHttpUrl(
          row.source_url,
          `DB direct_evidence ${row.policy_id} <-> ${fid}`
        ),
        review_status: 'verified',
      });
    } else if (
      ['country', 'subnational_region', 'sector'].includes(row.link_type)
    ) {
      geographic_context.push({
        policy_id: row.policy_id,
        policy_title: policyTitle(row.policy_id),
        link_type: row.link_type,
        context_disclaimer: 'jurisdictional_context_only',
        confidence: row.confidence ?? null,
        review_status: row.review_status ?? null,
        evidence: row.evidence ?? null,
      });
    }
  }

  const unverified_direct_candidates = (
    supplement?.unverified_direct_candidates ?? []
  ).map((cand) => {
    const src = sourceMap.get(cand.source_ref);
    return {
      policy_id: cand.policy_id,
      policy_title: policyTitle(cand.policy_id),
      link_type: 'evidence',
      proposed_relation_subtype: cand.proposed_relation_subtype ?? null,
      alternative_relation_subtype: cand.alternative_relation_subtype ?? null,
      action: cand.action,
      rationale: pickLocalized(cand.rationale, lang) ?? '',
      source_url: src.url,
      source_ref: cand.source_ref,
      review_status: cand.review_status,
      reviewer: null,
      reviewed_at: null,
    };
  });

  const value_chain = {};
  for (const key of VALUE_CHAIN_KEYS) {
    const slot = supplement?.value_chain?.[key];
    value_chain[key] = slot
      ? {
          value: pickLocalized(slot.value, lang),
          state: slot.state,
          source_ref: slot.source_ref ?? null,
        }
      : { value: null, state: 'unknown', source_ref: null };
  }

  const timeline = supplement?.timeline
    ? supplement.timeline.map((item) => ({
        stage: item.stage,
        label: pickLocalized(item.label, lang) ?? item.stage,
        date: item.date ?? null,
        date_precision: item.date_precision,
        summary: pickLocalized(item.summary, lang),
        source_ref: item.source_ref ?? null,
        locator: item.locator ?? null,
        quote_excerpt: item.quote_excerpt ?? null,
        review_status: item.review_status,
        reviewer: item.reviewer ?? null,
        reviewed_at: item.reviewed_at ?? null,
      }))
    : buildBaselineTimeline(i18n, lang);

  const sources = (supplement?.sources ?? []).map((src) => ({
    id: src.id,
    url: src.url,
    tier: src.tier,
    publisher: src.publisher ?? null,
    title: src.title ?? null,
    published_at: src.published_at ?? null,
    evidence_level: src.evidence_level,
    review_status: src.review_status,
    locator: src.locator ?? null,
  }));

  const missing_fields = (supplement?.missing_fields ?? []).map((m) => ({
    field: m.field,
    state: m.state,
    reason: pickLocalized(m.reason, lang) ?? m.state,
  }));
  const deployment = {
    estimated_capacity_mtpa: numericDeploymentField(
      facilityRow.estimated_capacity
    ),
    announced_capacity_min: numericDeploymentField(
      facilityRow.announced_capacity_min
    ),
    announced_capacity_max: numericDeploymentField(
      facilityRow.announced_capacity_max
    ),
    announced_capacity_raw: stringDeploymentField(
      facilityRow.announced_capacity_raw
    ),
    investment_scale: stringDeploymentField(facilityRow.investment_scale),
    facility_type: stringDeploymentField(i18n.type),
    sector: stringDeploymentField(i18n.sector),
    fate_of_carbon: stringDeploymentField(i18n.fate_of_carbon),
    capture_technology: stringDeploymentField(i18n.capture_technology),
    storage_type: stringDeploymentField(i18n.storage_type),
  };
  for (const [k, v] of Object.entries(deployment)) {
    if (v.state === 'not_disclosed') {
      missing_fields.push({
        field: `deployment.${k}`,
        state: 'not_disclosed',
        reason:
          lang === 'zh'
            ? '数据库基线记录未披露该字段。'
            : 'Field is not disclosed in the baseline database record.',
      });
    }
  }

  const conflicts = (supplement?.conflicts ?? []).map((c) => ({
    topic: c.topic,
    summary: pickLocalized(c.summary, lang) ?? c.topic,
    sources: c.sources ?? [],
  }));

  const unverified_items = [];
  for (const m of timeline) {
    if (m.review_status !== 'verified') {
      unverified_items.push({
        kind: 'milestone',
        ref: `${m.stage}:${m.date ?? 'unknown'}`,
        summary:
          lang === 'zh'
            ? `里程碑「${m.label}」状态为 ${m.review_status}，待人工签核。`
            : `Milestone "${m.label}" is ${m.review_status} pending human signoff.`,
      });
    }
  }
  for (const [k, slot] of Object.entries(value_chain)) {
    if (slot.state === 'unverified' || slot.state === 'conflict') {
      unverified_items.push({
        kind: 'value_chain',
        ref: `value_chain.${k}`,
        summary:
          lang === 'zh'
            ? `价值链节点 ${k} 状态为 ${slot.state}，待人工签核。`
            : `Value-chain slot ${k} is ${slot.state} pending human signoff.`,
      });
    }
  }
  for (const cand of unverified_direct_candidates) {
    unverified_items.push({
      kind: 'candidate_policy_link',
      ref: `${cand.policy_id}:${cand.proposed_relation_subtype ?? 'null'}`,
      summary:
        lang === 'zh'
          ? `候选直接政策关联 ${cand.policy_id}（${cand.action}）待人工签核。`
          : `Candidate direct policy link ${cand.policy_id} (${cand.action}) pending human signoff.`,
    });
  }
  if (facilityRow.precision && facilityRow.precision !== 'exact') {
    unverified_items.push({
      kind: 'coordinate',
      ref: `coordinates:${facilityRow.precision}`,
      summary:
        lang === 'zh'
          ? `设施坐标精度为 ${facilityRow.precision}，非精确厂址坐标。`
          : `Facility coordinate precision is "${facilityRow.precision}", not exact plant coordinates.`,
    });
  }
  for (const note of supplement?.unverified_notes ?? []) {
    unverified_items.push({
      kind: 'note',
      ref: note.ref,
      summary: pickLocalized(note.summary, lang) ?? note.ref,
    });
  }

  const ts = buildTimeSemantics({
    tier: 'focus_set',
    publishedAt: null,
    lastVerifiedAt: facilityRow.provenance_last_audit_date || null,
    cadenceDays: focusSet.cadence_days.facility,
    validFrom: null,
    validTo: null,
  });

  const hasCountryProfile = countryProfileIds.has(facilityRow.country);

  return {
    schema_version: '1.0.0',
    data_as_of: dataAsOf,
    source_db_sha256: sourceDbSha256,
    identity: {
      facility_id: fid,
      name: i18n.name || fid,
      lang,
      country: facilityRow.country,
      region: i18n.region || null,
      phase: i18n.phase || null,
      hub: i18n.hub || null,
      status: facilityRow.status || null,
      curation_tier: ts.curation_tier,
      passport_wave: focusEntry.passport_wave,
      coordinates: {
        lat: typeof facilityRow.lat === 'number' ? facilityRow.lat : null,
        lng: typeof facilityRow.lng === 'number' ? facilityRow.lng : null,
        precision: facilityRow.precision || null,
      },
      operators_and_partners: {
        operator: i18n.operator || null,
        partners,
      },
      country_governance_ref: {
        country_id: hasCountryProfile ? facilityRow.country : null,
        file: hasCountryProfile ? '../countries.json' : null,
        status: hasCountryProfile ? 'linked' : 'not_available',
      },
    },
    deployment,
    value_chain,
    typed_policy_links: {
      direct_evidence,
      unverified_direct_candidates,
      geographic_context,
    },
    timeline,
    evidence: {
      sources,
      facility_news_summary: newsSummary,
    },
    uncertainty: {
      missing_fields,
      conflicts,
      unverified_items,
      time_semantics: {
        published_at: ts.published_at,
        last_verified_at: ts.last_verified_at,
        next_review_due: ts.next_review_due,
        valid_from: ts.valid_from,
        valid_to: ts.valid_to,
      },
      known_limitations: (supplement?.known_limitations ?? []).map((item) =>
        pickLocalized(item, lang)
      ),
    },
  };
}

export function passportFiles(
  db,
  {
    supplementsDir = DEFAULT_SUPPLEMENTS_DIR,
    focusSet = loadFocusSet(),
    dataAsOf = getDatasetAsOfIso(db),
    sourceDbSha256 = '0'.repeat(64),
    schemaPath = DEFAULT_SCHEMA_PATH,
  } = {}
) {
  const validate = createSchemaValidator(schemaPath);
  const supplements = loadPassportSupplements(supplementsDir);
  const knownFacilityIds = new Set(
    queryRows(db, 'SELECT id FROM facilities').map((r) => String(r.id))
  );
  const knownPolicyIds = new Set(
    queryRows(db, 'SELECT id FROM policies').map((r) => String(r.id))
  );
  const countryProfileIds = new Set(
    queryRows(db, 'SELECT id FROM country_profiles').map((r) => String(r.id))
  );
  const policyTitlesByLang = new Map([
    ['en', new Map()],
    ['zh', new Map()],
  ]);
  for (const row of queryRows(
    db,
    'SELECT policy_id, lang, title FROM policy_i18n'
  )) {
    if (policyTitlesByLang.has(row.lang)) {
      policyTitlesByLang.get(row.lang).set(row.policy_id, row.title);
    }
  }

  // Validate every supplement file even before building
  for (const [fid, supp] of supplements) {
    if (!focusSet.facilityIdSet.has(fid)) {
      throw new PassportError(
        'NOT_IN_FOCUS_SET',
        `Supplement exists for facility ${fid} outside focus-set.json.`
      );
    }
    validatePassportSupplement(supp, { knownFacilityIds, knownPolicyIds });
  }

  // Publish passports for every facility that has a supplement (Wave 1 first).
  const targetFacilities = [...focusSet.facilities]
    .filter((f) => supplements.has(String(f.id)))
    .sort(
      (a, b) =>
        a.passport_wave - b.passport_wave ||
        String(a.id).localeCompare(String(b.id))
    );

  const outputs = new Map();
  const records = [];
  for (const entry of targetFacilities) {
    const fid = String(entry.id);
    const supplement = supplements.get(fid);
    for (const lang of ['en', 'zh']) {
      const passport = buildProjectPassport({
        db,
        focusSet,
        facilityId: fid,
        lang,
        supplement,
        dataAsOf,
        sourceDbSha256,
        policyTitlesByLang,
        countryProfileIds,
        knownFacilityIds,
        knownPolicyIds,
      });
      validate(passport, `${fid}.${lang}`);
      const rel = `projects/${fid}.${lang}.json`;
      const content = JSON.stringify(passport, null, 2) + '\n';
      const bytes = Buffer.from(content, 'utf8');
      outputs.set(rel, content);
      records.push({
        facility_id: fid,
        lang,
        name: passport.identity.name,
        country: passport.identity.country,
        passport_wave: passport.identity.passport_wave,
        curation_tier: passport.identity.curation_tier,
        direct_evidence_count:
          passport.typed_policy_links.direct_evidence.length,
        unverified_candidate_count:
          passport.typed_policy_links.unverified_direct_candidates.length,
        file: rel,
        sha256: sha256(bytes),
        bytes: bytes.length,
      });
    }
  }

  const indexPayload = {
    schema_version: '1.0.0',
    data_as_of: dataAsOf,
    source_db_sha256: sourceDbSha256,
    count: records.length,
    project_count: targetFacilities.length,
    records,
  };
  outputs.set('index.json', JSON.stringify(indexPayload, null, 2) + '\n');
  return outputs;
}

export function publishPassportFiles(outputs, outDir = DEFAULT_OUTPUT_DIR) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const [rel, content] of outputs) {
    const target = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
  }
  pruneStaleFiles(outDir, outputs);
}

export async function generateProjectPassports({
  db: injectedDb = null,
  dbBytes: injectedDbBytes = null,
  dbPath = DEFAULT_DB_PATH,
  supplementsDir = DEFAULT_SUPPLEMENTS_DIR,
  outDir = DEFAULT_OUTPUT_DIR,
  schemaPath = DEFAULT_SCHEMA_PATH,
  check = false,
} = {}) {
  const dbBytes = injectedDbBytes ?? fs.readFileSync(dbPath);
  let db = injectedDb;
  if (!db) {
    const SQL = await initSqlJs();
    db = new SQL.Database(new Uint8Array(dbBytes));
  }
  try {
    const outputs = passportFiles(db, {
      supplementsDir,
      dataAsOf: getDatasetAsOfIso(db),
      sourceDbSha256: sha256(dbBytes),
      schemaPath,
    });
    if (check) {
      const mismatches = [];
      for (const [rel, expected] of outputs) {
        const target = path.join(outDir, rel);
        if (
          !fs.existsSync(target) ||
          fs.readFileSync(target, 'utf8') !== expected
        ) {
          mismatches.push(rel);
        }
      }
      if (mismatches.length > 0) {
        throw new PassportError(
          'PASSPORT_DRIFT',
          `Passport drift detected: ${mismatches.join(', ')}`
        );
      }
      return { outputs, index: JSON.parse(outputs.get('index.json')) };
    }
    publishPassportFiles(outputs, outDir);
    return { outputs, index: JSON.parse(outputs.get('index.json')) };
  } finally {
    if (!injectedDb) db.close();
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const check = process.argv.includes('--check');
  generateProjectPassports({ check })
    .then(({ index }) => {
      console.log(
        `Project passports ${check ? 'verified' : 'generated'}: ${index.project_count} projects (${index.count} bilingual files)`
      );
    })
    .catch((error) => {
      console.error(`Failed to generate project passports: ${error.message}`);
      process.exitCode = 1;
    });
}
