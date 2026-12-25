import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import {
  HUB_POLICIES_FILENAME,
  HUB_POLICIES_HEADER,
  exportHubPoliciesTable,
} from './export-hub-policies-table.mjs';
import { getDatasetAsOf } from './lib/sqlite-query.mjs';
import {
  resolveMonographUrl,
  validateHubPoliciesTable,
  validateMonograph,
} from './sync-monograph.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIVE_DIR = path.join(ROOT, 'public', 'monograph');
const SYNC_SCRIPT = path.join(ROOT, 'scripts', 'sync-monograph.mjs');
const DB_PATH = path.join(
  ROOT,
  'agent',
  'ccus-ai-agent',
  'db',
  'ccus_master.sqlite'
);

function makeTempCopy(fn, { includeHubPolicies = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccus-monograph-test-'));
  try {
    fs.copyFileSync(
      path.join(LIVE_DIR, 'ccs-handbook.html'),
      path.join(dir, 'ccs-handbook.html')
    );
    fs.copyFileSync(
      path.join(LIVE_DIR, 'monograph-manifest.json'),
      path.join(dir, 'monograph-manifest.json')
    );
    const liveHubPolicies = path.join(LIVE_DIR, HUB_POLICIES_FILENAME);
    if (includeHubPolicies && fs.existsSync(liveHubPolicies)) {
      fs.copyFileSync(liveHubPolicies, path.join(dir, HUB_POLICIES_FILENAME));
    }
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('monograph integration contract', () => {
  it('passes --check on the live public/monograph snapshot', () => {
    const res = spawnSync(process.execPath, [SYNC_SCRIPT, '--check'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.status, 'ok');
    assert.equal(parsed.stats.chapters, 18);
    assert.equal(parsed.stats.sections, 106);
    assert.equal(parsed.stats.parts, 6);
    assert.equal(parsed.stats.ledger_entries, 279);
    assert.equal(parsed.stats.projects, 11);
    assert.equal(parsed.stats.policies, 130);
    assert.equal(parsed.hub_policies.policy_count, 130);
    assert.equal(parsed.hub_policies.source, 'ccus_master.sqlite');
  });

  it('fails --check when HTML bytes are tampered', () => {
    makeTempCopy((dir) => {
      const htmlPath = path.join(dir, 'ccs-handbook.html');
      fs.appendFileSync(htmlPath, '\n<!-- tampered -->\n', 'utf8');
      const res = spawnSync(
        process.execPath,
        [SYNC_SCRIPT, '--check', '--out-dir', dir],
        { cwd: ROOT, encoding: 'utf8' }
      );
      assert.equal(res.status, 1);
      assert.match(res.stderr, /SHA-256 mismatch/);
    });
  });

  it('fails cleanly when public/monograph directory is missing', () => {
    const missingDir = path.join(
      os.tmpdir(),
      `ccus-monograph-missing-${Date.now()}`
    );
    const res = spawnSync(
      process.execPath,
      [SYNC_SCRIPT, '--check', '--out-dir', missingDir],
      { cwd: ROOT, encoding: 'utf8' }
    );
    assert.equal(res.status, 1);
    assert.match(res.stderr, /Missing monograph HTML/);
  });

  it('fails validation on duplicate chapter IDs', () => {
    makeTempCopy((dir) => {
      const manifestPath = path.join(dir, 'monograph-manifest.json');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      manifest.chapters[1].id = manifest.chapters[0].id;
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
      const result = validateMonograph({ outDir: dir });
      assert.equal(result.ok, false);
      assert.ok(
        result.errors.some((e) => /Duplicate or missing chapter id/.test(e)),
        `Expected duplicate chapter id error, got: ${result.errors.join('; ')}`
      );
    });
  });

  it('fails validation on unsupported #ch14 hash links', () => {
    makeTempCopy((dir) => {
      const manifestPath = path.join(dir, 'monograph-manifest.json');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      manifest.quick_routes[0].href = 'monograph/ccs-handbook.html#ch14';
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
      const result = validateMonograph({ outDir: dir });
      assert.equal(result.ok, false);
      assert.ok(
        result.errors.some((e) => /unknown monograph hash "#ch14"/.test(e)),
        `Expected invalid hash error, got: ${result.errors.join('; ')}`
      );
    });
  });

  it('applies SITE_BASE prefix cleanly without duplicating base segments', () => {
    assert.equal(
      resolveMonographUrl('/ccus-policy-hub', 'monograph/ccs-handbook.html'),
      '/ccus-policy-hub/monograph/ccs-handbook.html'
    );
    assert.equal(
      resolveMonographUrl(
        '/ccus-policy-hub/',
        '/monograph/ccs-handbook.html#c13'
      ),
      '/ccus-policy-hub/monograph/ccs-handbook.html#c13'
    );
    assert.equal(
      resolveMonographUrl(
        '/ccus-policy-hub',
        '/ccus-policy-hub/monograph/ccs-handbook.html#c2'
      ),
      '/ccus-policy-hub/monograph/ccs-handbook.html#c2'
    );
    assert.equal(
      resolveMonographUrl('', 'monograph/ccs-handbook.html#c11'),
      '/monograph/ccs-handbook.html#c11'
    );
    assert.equal(
      resolveMonographUrl('/ccus-policy-hub', 'https://example.com/guide'),
      'https://example.com/guide'
    );
  });
});

describe('hub-policies-table.json export and validation', () => {
  it('exports all 130 policies deterministically from SQLite', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccus-hub-table-test-'));
    const outA = path.join(dir, 'a.json');
    const outB = path.join(dir, 'b.json');
    const SQL = await initSqlJs();
    const db = new SQL.Database(new Uint8Array(fs.readFileSync(DB_PATH)));
    try {
      const expectedAsOf = getDatasetAsOf(db);
      const first = await exportHubPoliciesTable({ db, outPath: outA });
      const second = await exportHubPoliciesTable({ db, outPath: outB });
      const bytesA = fs.readFileSync(outA);
      const bytesB = fs.readFileSync(outB);

      assert.ok(bytesA.equals(bytesB), 'Two exports must be byte-identical');
      assert.equal(first.policyCount, 130);
      assert.equal(second.policyCount, 130);
      assert.equal(first.payload.generated_at, expectedAsOf);
      assert.equal(first.payload.rows.length, 131);
      assert.deepEqual(first.payload.rows[0], [...HUB_POLICIES_HEADER]);

      const dataRows = first.payload.rows.slice(1);
      for (const row of dataRows) {
        assert.equal(row.length, 7);
        for (const cell of row) {
          assert.equal(typeof cell, 'string');
          assert.ok(
            !/[\r\n]/.test(cell),
            `Unexpected newline in cell: ${cell}`
          );
        }
      }

      const verifiedCount = dataRows.filter((r) => r[6] === 'verified').length;
      const draftCount = dataRows.filter((r) => r[6] === 'draft').length;
      assert.equal(verifiedCount, 124);
      assert.equal(draftCount, 6);

      const check = validateHubPoliciesTable(outA);
      assert.equal(check.ok, true, check.errors.join('; '));
      assert.equal(check.policyCount, 130);
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects rows.length < 2', () => {
    makeTempCopy(
      (dir) => {
        const p = path.join(dir, HUB_POLICIES_FILENAME);
        fs.writeFileSync(
          p,
          JSON.stringify({
            name: 'test',
            generated_at: '2026-10-28',
            source: 'ccus_master.sqlite',
            rows: [[...HUB_POLICIES_HEADER]],
          })
        );
        const result = validateMonograph({ outDir: dir });
        assert.equal(result.ok, false);
        assert.ok(
          result.errors.some((e) => /at least 2 rows/.test(e)),
          `Got: ${result.errors.join('; ')}`
        );
      },
      { includeHubPolicies: false }
    );
  });

  it('rejects null cells', () => {
    makeTempCopy(
      (dir) => {
        const p = path.join(dir, HUB_POLICIES_FILENAME);
        fs.writeFileSync(
          p,
          JSON.stringify({
            name: 'test',
            generated_at: '2026-10-28',
            source: 'ccus_master.sqlite',
            rows: [
              [...HUB_POLICIES_HEADER],
              ['p-1', '美国', 'Test', '2024', '经济激励', null, 'verified'],
            ],
          })
        );
        const result = validateMonograph({ outDir: dir });
        assert.equal(result.ok, false);
        assert.ok(
          result.errors.some((e) => /must be a string \(got null\)/.test(e)),
          `Got: ${result.errors.join('; ')}`
        );
      },
      { includeHubPolicies: false }
    );
  });

  it('rejects duplicate policy IDs', () => {
    makeTempCopy(
      (dir) => {
        const p = path.join(dir, HUB_POLICIES_FILENAME);
        fs.writeFileSync(
          p,
          JSON.stringify({
            name: 'test',
            generated_at: '2026-10-28',
            source: 'ccus_master.sqlite',
            rows: [
              [...HUB_POLICIES_HEADER],
              [
                'dup-id',
                '美国',
                'Policy A',
                '2024',
                '经济激励',
                'scope',
                'verified',
              ],
              [
                'dup-id',
                '中国',
                'Policy B',
                '2025',
                '战略引导',
                'scope',
                'draft',
              ],
            ],
          })
        );
        const result = validateMonograph({ outDir: dir });
        assert.equal(result.ok, false);
        assert.ok(
          result.errors.some((e) => /duplicate policy ID "dup-id"/.test(e)),
          `Got: ${result.errors.join('; ')}`
        );
      },
      { includeHubPolicies: false }
    );
  });

  it('requires hub-policies-table.json when requireHubPolicies is true', () => {
    makeTempCopy(
      (dir) => {
        const optionalResult = validateMonograph({
          outDir: dir,
          requireHubPolicies: false,
        });
        assert.equal(optionalResult.ok, true, optionalResult.errors.join('; '));

        const requiredResult = validateMonograph({
          outDir: dir,
          requireHubPolicies: true,
        });
        assert.equal(requiredResult.ok, false);
        assert.ok(
          requiredResult.errors.some((e) =>
            /Missing hub policies table/.test(e)
          ),
          `Got: ${requiredResult.errors.join('; ')}`
        );
      },
      { includeHubPolicies: false }
    );
  });
});
