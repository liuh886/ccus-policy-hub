/**
 * focus-set.mjs
 *
 * Loads and validates the curated Focus Set manifest (`scripts/data/focus-set.json`)
 * and provides pure deterministic UTC time-semantics helpers for tiered curation.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { queryRows } from './sqlite-query.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const FOCUS_SET_PATH = path.join(__dirname, '../data/focus-set.json');
export const FOCUS_SET_SCHEMA_VERSION = '1.0.0';
export const CURATION_TIERS = new Set(['focus_set', 'baseline']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertPositiveInteger(value, label) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer (got ${value})`);
  }
}

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${label} must be a non-empty string`);
  }
}

/**
 * Parse a strict YYYY-MM-DD calendar date into UTC epoch milliseconds.
 * Rejects impossible dates such as 2026-02-30.
 */
export function parseStrictIsoDate(value, label = 'date') {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) {
    throw new Error(
      `Invalid ISO date for ${label}: expected YYYY-MM-DD, got ${JSON.stringify(value)}`
    );
  }
  const [year, month, day] = value.split('-').map(Number);
  const ms = Date.UTC(year, month - 1, day);
  if (new Date(ms).toISOString().slice(0, 10) !== value) {
    throw new Error(
      `Invalid calendar date for ${label}: ${JSON.stringify(value)}`
    );
  }
  return ms;
}

function normalizeOptionalIsoDate(value, label) {
  if (value === null || value === undefined || value === '') return null;
  parseStrictIsoDate(value, label);
  return value;
}

/**
 * Deterministic UTC review-due calculation matching `scripts/maintenance-review.mjs`
 * (`Date.parse(YYYY-MM-DDT00:00:00Z) + intervalDays * 86400000`, `.toISOString().slice(0, 10)`).
 * Returns `null` when `lastVerifiedAt` is null/undefined/empty; throws on malformed dates
 * or non-positive/non-integer intervals.
 */
export function computeNextReviewDue(lastVerifiedAt, intervalDays) {
  assertPositiveInteger(intervalDays, 'intervalDays');
  if (
    lastVerifiedAt === null ||
    lastVerifiedAt === undefined ||
    lastVerifiedAt === ''
  ) {
    return null;
  }
  const ms = parseStrictIsoDate(lastVerifiedAt, 'lastVerifiedAt');
  return new Date(ms + intervalDays * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Build canonical per-record time-semantics fields.
 * Baseline records ALWAYS emit `next_review_due: null`.
 */
export function buildTimeSemantics({
  tier,
  publishedAt = null,
  lastVerifiedAt = null,
  cadenceDays,
  validFrom = null,
  validTo = null,
}) {
  if (!CURATION_TIERS.has(tier)) {
    throw new Error(
      `Invalid curation_tier: expected "focus_set" or "baseline", got ${JSON.stringify(tier)}`
    );
  }
  if (tier === 'focus_set' || cadenceDays !== undefined) {
    assertPositiveInteger(cadenceDays, 'cadenceDays');
  }
  const published_at = normalizeOptionalIsoDate(publishedAt, 'published_at');
  const last_verified_at = normalizeOptionalIsoDate(
    lastVerifiedAt,
    'last_verified_at'
  );
  const valid_from = normalizeOptionalIsoDate(validFrom, 'valid_from');
  const valid_to = normalizeOptionalIsoDate(validTo, 'valid_to');
  const next_review_due =
    tier === 'focus_set'
      ? computeNextReviewDue(last_verified_at, cadenceDays)
      : null;

  return {
    curation_tier: tier,
    published_at,
    last_verified_at,
    next_review_due,
    valid_from,
    valid_to,
  };
}

/**
 * Validate a parsed Focus Set manifest object and return normalized data plus ID lookup sets.
 */
export function validateFocusSet(manifest) {
  if (!isPlainObject(manifest)) {
    throw new Error('Focus set manifest must be a JSON object');
  }
  if (manifest.schema_version !== FOCUS_SET_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported focus set schema_version: expected ${FOCUS_SET_SCHEMA_VERSION}, got ${JSON.stringify(manifest.schema_version)}`
    );
  }
  if (!isPlainObject(manifest.cadence_days)) {
    throw new Error('Focus set cadence_days must be an object');
  }
  assertPositiveInteger(manifest.cadence_days.policy, 'cadence_days.policy');
  assertPositiveInteger(
    manifest.cadence_days.facility,
    'cadence_days.facility'
  );

  if (!Array.isArray(manifest.policies) || manifest.policies.length === 0) {
    throw new Error('Focus set policies must be a non-empty array');
  }
  const policyIdSet = new Set();
  for (const [index, entry] of manifest.policies.entries()) {
    if (!isPlainObject(entry)) {
      throw new Error(`Focus set policies[${index}] must be an object`);
    }
    assertNonEmptyString(entry.id, `policies[${index}].id`);
    assertNonEmptyString(entry.theme, `policies[${index}].theme`);
    if (policyIdSet.has(entry.id)) {
      throw new Error(`Duplicate Focus Set policy id: ${entry.id}`);
    }
    policyIdSet.add(entry.id);
  }

  if (!Array.isArray(manifest.facilities) || manifest.facilities.length === 0) {
    throw new Error('Focus set facilities must be a non-empty array');
  }
  const facilityIdSet = new Set();
  for (const [index, entry] of manifest.facilities.entries()) {
    if (!isPlainObject(entry)) {
      throw new Error(`Focus set facilities[${index}] must be an object`);
    }
    assertNonEmptyString(entry.id, `facilities[${index}].id`);
    assertNonEmptyString(entry.theme, `facilities[${index}].theme`);
    if (entry.passport_wave !== 1 && entry.passport_wave !== 2) {
      throw new Error(
        `facilities[${index}].passport_wave must be 1 or 2 (got ${JSON.stringify(entry.passport_wave)})`
      );
    }
    if (facilityIdSet.has(entry.id)) {
      throw new Error(`Duplicate Focus Set facility id: ${entry.id}`);
    }
    facilityIdSet.add(entry.id);
  }

  if (!Array.isArray(manifest.reserved_slots)) {
    throw new Error('Focus set reserved_slots must be an array');
  }
  const slotNames = new Set();
  for (const [index, entry] of manifest.reserved_slots.entries()) {
    if (!isPlainObject(entry)) {
      throw new Error(`Focus set reserved_slots[${index}] must be an object`);
    }
    assertNonEmptyString(entry.slot, `reserved_slots[${index}].slot`);
    assertNonEmptyString(entry.status, `reserved_slots[${index}].status`);
    assertNonEmptyString(entry.theme, `reserved_slots[${index}].theme`);
    if (slotNames.has(entry.slot)) {
      throw new Error(`Duplicate Focus Set reserved slot: ${entry.slot}`);
    }
    slotNames.add(entry.slot);
  }

  return {
    schema_version: manifest.schema_version,
    cadence_days: {
      policy: manifest.cadence_days.policy,
      facility: manifest.cadence_days.facility,
    },
    policies: manifest.policies.map((entry) => ({
      id: entry.id,
      theme: entry.theme,
    })),
    facilities: manifest.facilities.map((entry) => ({
      id: entry.id,
      theme: entry.theme,
      passport_wave: entry.passport_wave,
    })),
    reserved_slots: manifest.reserved_slots.map((entry) => ({ ...entry })),
    policyIdSet,
    facilityIdSet,
  };
}

/**
 * Load and validate `scripts/data/focus-set.json`.
 */
export function loadFocusSet(filePath = FOCUS_SET_PATH) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return validateFocusSet(raw);
}

/**
 * Verify every Focus Set policy and facility ID exists in the supplied ID collections.
 */
export function validateFocusSetAgainstRecords(
  focusSet,
  { policyIds, facilityIds }
) {
  const knownPolicies = new Set([...policyIds].map(String));
  const knownFacilities = new Set([...facilityIds].map(String));

  const missingPolicies = focusSet.policies
    .map((entry) => entry.id)
    .filter((id) => !knownPolicies.has(id));
  if (missingPolicies.length > 0) {
    throw new Error(
      `Focus Set references unknown policy ID(s): ${missingPolicies.join(', ')}`
    );
  }

  const missingFacilities = focusSet.facilities
    .map((entry) => entry.id)
    .filter((id) => !knownFacilities.has(id));
  if (missingFacilities.length > 0) {
    throw new Error(
      `Focus Set references unknown facility ID(s): ${missingFacilities.join(', ')}`
    );
  }

  return true;
}

/**
 * Verify every Focus Set policy and facility ID exists in the live SQLite SSOT.
 * Accepts either a raw sql.js `Database` or a `SqlJsDatabase` wrapper.
 */
export function validateFocusSetAgainstDb(focusSet, db) {
  const rawDb = typeof db?.prepare === 'function' ? db : db?.db;
  const policyIds = queryRows(rawDb, 'SELECT id FROM policies').map(
    (row) => row.id
  );
  const facilityIds = queryRows(rawDb, 'SELECT id FROM facilities').map((row) =>
    String(row.id)
  );
  return validateFocusSetAgainstRecords(focusSet, { policyIds, facilityIds });
}
