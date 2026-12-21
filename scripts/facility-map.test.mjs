/**
 * facility-map.test.mjs
 *
 * Pure helper unit tests for src/scripts/facilityMap.ts and
 * src/lib/facilityWorkspaceState.mjs (zero DOM dependency).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEsriRasterFallbackStyle,
  classifyFacilityMarkerStatus,
  getCartoStyleUrl,
  getEsriTileUrl,
  markerVisualStyle,
  renderFacilityPopupHtml,
  renderMapErrorHtml,
} from '../src/scripts/facilityMap.ts';
import {
  buildFacilitiesGeoJson,
  capacityToRadius,
  computeMapLibreBounds,
  computeSafeMaxZoomForPrecision,
  renderHoverTooltipHtml,
  renderInspectorCardHtml,
  renderStoryPanelHtml,
} from '../src/lib/facilityWorkspaceState.mjs';
import { MAP_STORIES } from '../src/data/mapStories.ts';
import { t as translateUi } from '../src/i18n/ui.ts';

describe('classifyFacilityMarkerStatus', () => {
  it('classifies Chinese and English operational statuses as emerald operational', () => {
    assert.deepStrictEqual(classifyFacilityMarkerStatus('运行中'), {
      color: '#10b981',
      category: 'operational',
    });
    assert.deepStrictEqual(classifyFacilityMarkerStatus('Operational'), {
      color: '#10b981',
      category: 'operational',
    });
  });

  it('classifies Chinese and English construction statuses as amber construction', () => {
    assert.deepStrictEqual(classifyFacilityMarkerStatus('建设中'), {
      color: '#f59e0b',
      category: 'construction',
    });
    assert.deepStrictEqual(classifyFacilityMarkerStatus('Under construction'), {
      color: '#f59e0b',
      category: 'construction',
    });
  });

  it('classifies Chinese and English planned statuses as blue planned', () => {
    assert.deepStrictEqual(classifyFacilityMarkerStatus('计划中'), {
      color: '#3b82f6',
      category: 'planned',
    });
    assert.deepStrictEqual(classifyFacilityMarkerStatus('Planned'), {
      color: '#3b82f6',
      category: 'planned',
    });
  });

  it('classifies cancelled, suspended, and unknown statuses as slate inactive', () => {
    for (const status of ['Cancelled', '已取消', 'Suspended', '', 'Unknown']) {
      assert.deepStrictEqual(classifyFacilityMarkerStatus(status), {
        color: '#94a3b8',
        category: 'inactive',
      });
    }
  });
});

describe('markerVisualStyle', () => {
  it('returns distinct opacity and border widths by coordinate precision', () => {
    assert.deepStrictEqual(markerVisualStyle('exact'), {
      opacity: 1.0,
      borderWidth: '2.5px',
    });
    assert.deepStrictEqual(markerVisualStyle('state'), {
      opacity: 0.7,
      borderWidth: '1.5px',
    });
    assert.deepStrictEqual(markerVisualStyle('country'), {
      opacity: 0.4,
      borderWidth: '1.5px',
    });
    assert.deepStrictEqual(markerVisualStyle('approximate'), {
      opacity: 0.4,
      borderWidth: '1.5px',
    });
  });
});

describe('MapLibre basemap style helpers', () => {
  it('returns distinct dark and light CARTO GL style URLs', () => {
    const dark = getCartoStyleUrl(true);
    const light = getCartoStyleUrl(false);
    assert.match(dark, /dark-matter-gl-style\/style\.json$/);
    assert.match(light, /positron-gl-style\/style\.json$/);
    assert.notStrictEqual(dark, light);
  });

  it('returns dark and light Esri canvas basemap URLs and MapLibre fallback style', () => {
    const darkUrl = getEsriTileUrl(true);
    const lightUrl = getEsriTileUrl(false);
    assert.match(
      darkUrl,
      /World_Dark_Gray_Base\/MapServer\/tile\/\{z\}\/\{y\}\/\{x\}$/
    );
    assert.match(
      lightUrl,
      /World_Light_Gray_Base\/MapServer\/tile\/\{z\}\/\{y\}\/\{x\}$/
    );

    const fallback = buildEsriRasterFallbackStyle(true);
    assert.strictEqual(fallback.version, 8);
    assert.ok(fallback.sources['esri-canvas']);
    assert.strictEqual(fallback.layers[0].type, 'raster');
  });
});

describe('GeoJSON, zoom safety & bounds helpers', () => {
  it('converts [lat, lng] to GeoJSON [lng, lat] and skips placeholder coordinates', () => {
    const fc = buildFacilitiesGeoJson(
      [
        {
          id: '295',
          name: 'Northern Lights Phase 1',
          coordinates: [60.5604, 4.8848],
          precision: 'exact',
          status: 'Operational',
          estimatedCapacity: 1.5,
          announcedCapacityMax: 1.5,
          type: 'T&S',
          hub: 'Northern Lights',
        },
        {
          id: 'bad',
          name: 'Invalid',
          coordinates: [0.001, 0.001],
          precision: 'country',
          status: 'Planned',
        },
      ],
      {
        matchedIds: new Set(['295']),
        spotlightIds: new Set(['295']),
        selectedId: '295',
        evidenceIds: new Set(['295']),
      }
    );

    assert.strictEqual(fc.type, 'FeatureCollection');
    assert.strictEqual(fc.features.length, 1);
    assert.deepStrictEqual(
      fc.features[0].geometry.coordinates,
      [4.8848, 60.5604]
    );
    assert.strictEqual(fc.features[0].properties.isSpotlight, true);
    assert.strictEqual(fc.features[0].properties.isSelected, true);
    assert.strictEqual(fc.features[0].properties.hasEvidence, true);
    assert.ok(capacityToRadius(10) > capacityToRadius(1));
  });

  it('caps safe maxZoom according to coarsest coordinate precision', () => {
    assert.strictEqual(computeSafeMaxZoomForPrecision(['exact', 'exact']), 11);
    assert.strictEqual(computeSafeMaxZoomForPrecision(['exact', 'state']), 8);
    assert.strictEqual(
      computeSafeMaxZoomForPrecision(['exact', 'country']),
      5.5
    );
    assert.strictEqual(computeSafeMaxZoomForPrecision([]), 6.5);
  });

  it('computes MapLibre [[minLng, minLat], [maxLng, maxLat]] bounds', () => {
    const bounds = computeMapLibreBounds([
      [59.0, 9.7],
      [60.5, 4.8],
      [0.001, 0.001],
    ]);
    assert.deepStrictEqual(bounds, [
      [4.8, 59.0],
      [9.7, 60.5],
    ]);
    assert.strictEqual(computeMapLibreBounds([]), null);
  });
});

describe('renderFacilityPopupHtml & renderHoverTooltipHtml', () => {
  it('escapes XSS payloads in text fields and URI-encodes facility IDs in href', () => {
    const html = renderFacilityPopupHtml(
      {
        id: 'fac/1?x="y"&z=<script>',
        name: '<img src=x onerror=alert(1)>',
        coordinates: [51.5, -0.1],
        precision: 'exact',
        status: 'Operational <b onclick="x">',
        estimatedCapacity: null,
        announcedCapacityMax: 2.5,
        type: 'Capture & "Storage"',
      },
      {
        directoryHref: '/en/facilities/',
        t: (key) => translateUi('en', key),
      }
    );

    assert.doesNotMatch(html, /<img /);
    assert.doesNotMatch(html, /<script>/);
    assert.doesNotMatch(html, /<b onclick/);
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(
      html.includes('2.5 Mtpa | Operational &lt;b onclick=&quot;x&quot;&gt;')
    );
    assert.ok(html.includes('Precision: exact'));
  });

  it('renders escaped hover tooltip HTML', () => {
    const tip = renderHoverTooltipHtml(
      {
        name: '<b>Brevik</b>',
        status: 'Operational',
        capacity: 0.4,
        precision: 'state',
        color: '#10b981',
      },
      'en'
    );
    assert.doesNotMatch(tip, /<b>/);
    assert.ok(tip.includes('&lt;b&gt;Brevik&lt;/b&gt;'));
    assert.ok(tip.includes('0.4 Mtpa'));
    assert.ok(tip.includes('State / region approx.'));
  });
});

describe('renderInspectorCardHtml & renderStoryPanelHtml', () => {
  it('renders Mini Project Passport with verified evidence separated from jurisdictional context and escapes XSS', () => {
    const html = renderInspectorCardHtml(
      {
        id: '201',
        name: 'HeidelbergMaterials <script>Brevik</script>',
        country: 'Norway',
        region: 'Telemark',
        status: 'Operational',
        type: 'Capture',
        sector: 'Cement',
        hub: 'Northern Lights',
        precision: 'state',
        estimatedCapacity: 0.4,
        announcement: '2016',
      },
      {
        lang: 'en',
        siteBase: '/ccus',
        hubCount: 18,
        extras: {
          fid: '2020',
          operation: '2025',
          fateOfCarbon: 'Dedicated storage',
        },
        verifiedEvidence: [
          {
            policyId: 'norway-longship',
            policyTitle: 'Norway Longship',
            evidence: 'Official inauguration press release.',
            sourceUrl: 'https://example.com/longship',
            updatedAt: '2026-11-21',
          },
        ],
        jurisdictionalPolicyCount: 4,
        backToStoryLabel: 'Back to story chapter',
      }
    );

    assert.doesNotMatch(html, /<script>/);
    assert.ok(
      html.includes('HeidelbergMaterials &lt;script&gt;Brevik&lt;/script&gt;')
    );
    assert.ok(html.includes('data-focus-hub="Northern Lights"'));
    assert.ok(html.includes('18 linked records'));
    assert.ok(html.includes('Norway Longship'));
    assert.ok(html.includes('Verified'));
    assert.ok(html.includes('Jurisdictional context: 4 policies'));
    assert.ok(html.includes('Context only'));
    assert.ok(html.includes('href="/ccus/en/facilities/201/"'));
    assert.ok(html.includes('data-inspector-back-story'));
  });

  it('renders Storymapping chapter panel with tabs, spotlight chips, citations, and nav bounds', () => {
    const story = MAP_STORIES[0];
    const html = renderStoryPanelHtml(story, 1, {
      lang: 'zh',
      allStories: MAP_STORIES,
      spotlightFacilities: [
        { id: '201', name: 'Brevik CCS', status: '运行中' },
        { id: '295', name: 'Northern Lights Phase 1', status: '运行中' },
      ],
      evidenceRefsResolved: [
        {
          policyId: 'norway-longship',
          policyTitle: '挪威“长船”全规模CCS项目',
          evidence: 'Evidence text',
          sourceUrl: 'https://example.com/longship',
          updatedAt: '2026-11-21',
        },
      ],
      matchedCount: 3,
      siteBase: '/ccus',
    });

    assert.ok(html.includes('data-story-select="verified-evidence"'));
    assert.ok(html.includes('data-story-inspect-facility="201"'));
    assert.ok(html.includes('下方列表已同步：3 座设施'));
    assert.ok(html.includes('挪威“长船”全规模CCS项目'));
    assert.ok(html.includes('2 / 5'));
  });
});

describe('renderMapErrorHtml', () => {
  it('renders note when provided, omits note paragraph when empty, and escapes HTML', () => {
    const withNote = renderMapErrorHtml(
      'Failed <script>',
      'Note "quote" & more',
      'Retry <b>now</b>',
      '/facilities/?x="1"'
    );

    assert.doesNotMatch(withNote, /<script>/);
    assert.ok(withNote.includes('Failed &lt;script&gt;'));
    assert.ok(withNote.includes('Note &quot;quote&quot; &amp; more'));
    assert.ok(withNote.includes('Retry &lt;b&gt;now&lt;/b&gt;'));
    assert.ok(withNote.includes('href="/facilities/?x=&quot;1&quot;"'));

    const withoutNote = renderMapErrorHtml(
      'Map failed to load',
      '',
      'Browse list',
      '/en/facilities/'
    );
    assert.ok(withoutNote.includes('Map failed to load'));
    assert.ok(!withoutNote.includes('text-sm text-slate-500'));
    assert.ok(withoutNote.includes('href="/en/facilities/"'));
  });
});
