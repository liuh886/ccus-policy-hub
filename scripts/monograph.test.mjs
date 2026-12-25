import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveMonographUrl, validateMonograph } from './sync-monograph.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIVE_DIR = path.join(ROOT, 'public', 'monograph');
const SYNC_SCRIPT = path.join(ROOT, 'scripts', 'sync-monograph.mjs');

function makeTempCopy(fn) {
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
    assert.equal(parsed.stats.sections, 99);
    assert.equal(parsed.stats.parts, 6);
    assert.equal(parsed.stats.ledger_entries, 218);
    assert.equal(parsed.stats.projects, 11);
    assert.equal(parsed.stats.policies, 57);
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
