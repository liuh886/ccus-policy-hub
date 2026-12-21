/**
 * facilityWorkspaceState.mjs
 *
 * Pure, dependency-free helpers shared by the unified Facilities Workspace
 * (list, MapLibre map, Inspector Place Card, and Storymapping panel).
 * Zero DOM dependency so every helper is directly Node-testable.
 */

import { hasRenderableCoordinates } from './dataIndexCore.mjs';
import {
  classifyFacilityStatusCategory,
  facilityCapacity,
} from './facilityListQuery.mjs';
import { escapeHtml } from './html.mjs';

export const STATUS_COLORS_HEX = Object.freeze({
  operational: '#10b981',
  construction: '#f59e0b',
  planned: '#3b82f6',
  inactive: '#94a3b8',
});

export function statusColorForCategory(category) {
  return STATUS_COLORS_HEX[category] || STATUS_COLORS_HEX.inactive;
}

/**
 * Honest zoom cap based on the coarsest coordinate precision among target records.
 * Prevents implying pin-point accuracy on country/state centroids.
 */
export function computeSafeMaxZoomForPrecision(precisions = []) {
  const list = Array.from(precisions).filter(Boolean);
  if (list.length === 0) return 6.5;
  if (list.every((p) => p === 'exact')) return 11;
  if (list.some((p) => p === 'country' || p === 'approximate')) return 5.5;
  return 8;
}

export function precisionVisualMeta(precision, lang = 'zh') {
  const isEn = lang === 'en';
  if (precision === 'exact') {
    return {
      tier: 'exact',
      opacity: 0.96,
      strokeWidth: 2,
      label: isEn ? 'Exact site' : '精确坐标',
      toneClass:
        'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300',
      note: isEn
        ? 'Site-level coordinates verified in source dataset.'
        : '数据源记录为设施精确选址坐标。',
    };
  }
  if (precision === 'state') {
    return {
      tier: 'state',
      opacity: 0.8,
      strokeWidth: 1.5,
      label: isEn ? 'State / region approx.' : '省/州级近似',
      toneClass:
        'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300',
      note: isEn
        ? 'Approximate state or regional coordinate — not an exact plant footprint.'
        : '省/州或区域级近似坐标，不代表具体厂址位置。',
    };
  }
  return {
    tier: 'country',
    opacity: 0.62,
    strokeWidth: 1.25,
    label: isEn ? 'Country centroid' : '国家级质心',
    toneClass:
      'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    note: isEn
      ? 'Country-level placeholder centroid; zoom is intentionally capped.'
      : '国家级质心占位坐标，已限制放大倍率以避免选址误读。',
  };
}

/**
 * Computes a scaled circle radius (px) from recorded capacity (Mtpa).
 */
export function capacityToRadius(capacity) {
  const cap = Number(capacity) || 0;
  if (cap <= 0) return 5;
  return Number(
    Math.min(13, Math.max(5.5, 5 + Math.sqrt(cap) * 2.1)).toFixed(2)
  );
}

/**
 * Builds a MapLibre GeoJSON FeatureCollection from joined facility records.
 * Coordinates in source data are [lat, lng]; GeoJSON requires [lng, lat].
 *
 * @param {Array<Record<string, any>>} [records]
 * @param {{
 *   matchedIds?: Set<string> | null,
 *   spotlightIds?: Set<string> | null,
 *   selectedId?: string | null,
 *   evidenceIds?: Set<string> | null,
 * }} [options]
 */
export function buildFacilitiesGeoJson(
  records = [],
  {
    matchedIds = null,
    spotlightIds = null,
    selectedId = null,
    evidenceIds = null,
  } = {}
) {
  const features = [];
  const selectedKey = selectedId != null ? String(selectedId) : null;

  for (const rec of records ?? []) {
    const coords = rec?.coordinates;
    if (!hasRenderableCoordinates(coords)) continue;

    const id = String(rec.id);
    const lat = Number(coords[0]);
    const lng = Number(coords[1]);
    const category = classifyFacilityStatusCategory(rec.status);
    const cap = facilityCapacity(rec);
    const isMatch = matchedIds ? matchedIds.has(id) : true;
    const isSpotlight = spotlightIds ? spotlightIds.has(id) : false;
    const isSelected = selectedKey !== null && selectedKey === id;
    const hasEvidence = evidenceIds ? evidenceIds.has(id) : false;
    const precision = rec.precision || 'country';

    features.push({
      type: 'Feature',
      id: Number.isFinite(Number(id)) ? Number(id) : undefined,
      geometry: {
        type: 'Point',
        coordinates: [lng, lat],
      },
      properties: {
        id,
        name: String(rec.name ?? ''),
        country: String(rec.country ?? ''),
        region: String(rec.region ?? ''),
        status: String(rec.status ?? ''),
        statusCategory: category,
        color: statusColorForCategory(category),
        type: String(rec.type ?? ''),
        sector: String(rec.sector ?? ''),
        hub: String(rec.hub ?? ''),
        precision,
        capacity: cap,
        radius: capacityToRadius(cap),
        hasEvidence,
        isMatch,
        isSpotlight,
        isSelected,
      },
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

/**
 * Computes [[minLng, minLat], [maxLng, maxLat]] from [lat, lng] tuples.
 */
export function computeMapLibreBounds(latLngList = []) {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let count = 0;

  for (const coords of latLngList ?? []) {
    if (!hasRenderableCoordinates(coords)) continue;
    const lat = Number(coords[0]);
    const lng = Number(coords[1]);
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    count += 1;
  }

  if (count === 0) return null;
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function renderHoverTooltipHtml(props, lang = 'zh') {
  const isEn = lang === 'en';
  const safeName = escapeHtml(props?.name ?? '');
  const safeStatus = escapeHtml(props?.status ?? '');
  const color = escapeHtml(props?.color ?? STATUS_COLORS_HEX.inactive);
  const cap = Number(props?.capacity) || 0;
  const capText =
    cap > 0 ? `${cap} Mtpa` : isEn ? 'Undisclosed capacity' : '规模未披露';
  const precision = precisionVisualMeta(props?.precision, lang);

  return `<div class="fm-hover-tip">
    <div class="fm-hover-tip-title">
      <span class="fm-hover-dot" style="background:${color}"></span>
      <span>${safeName}</span>
    </div>
    <div class="fm-hover-tip-meta">
      <span>${safeStatus}</span>
      <span aria-hidden="true">·</span>
      <span>${escapeHtml(capText)}</span>
      <span aria-hidden="true">·</span>
      <span>${escapeHtml(precision.label)}</span>
    </div>
  </div>`;
}

/**
 * Renders the right-hand / bottom-sheet Mini Project Passport inspector card.
 *
 * @param {Record<string, any>} facility
 * @param {{
 *   lang?: 'zh' | 'en',
 *   siteBase?: string,
 *   hubCount?: number,
 *   extras?: Record<string, any> | null,
 *   verifiedEvidence?: Array<Record<string, any>>,
 *   jurisdictionalPolicyCount?: number,
 *   backToStoryLabel?: string,
 * }} [options]
 */
export function renderInspectorCardHtml(
  facility,
  {
    lang = 'zh',
    siteBase = '',
    hubCount = 0,
    extras = null,
    verifiedEvidence = [],
    jurisdictionalPolicyCount = 0,
    backToStoryLabel = '',
  } = {}
) {
  const isEn = lang === 'en';
  const cleanBase = String(siteBase || '').replace(/\/$/, '');
  const safeId = escapeHtml(String(facility?.id ?? ''));
  const detailHref = `${cleanBase}/${isEn ? 'en/facilities' : 'facilities'}/${encodeURIComponent(String(facility?.id ?? ''))}/`;
  const policyBaseHref = `${cleanBase}/${isEn ? 'en/policy' : 'policy'}/`;

  const category = classifyFacilityStatusCategory(facility?.status);
  const statusColor = statusColorForCategory(category);
  const precision = precisionVisualMeta(facility?.precision, lang);

  const estCap = Number(facility?.estimatedCapacity) || 0;
  const annCap = Number(facility?.announcedCapacityMax) || 0;
  const displayCap = estCap || annCap || 0;
  const capBasis = estCap
    ? isEn
      ? 'Estimated'
      : '估算口径'
    : annCap
      ? isEn
        ? 'Announced max'
        : '公告上限'
      : isEn
        ? 'Undisclosed'
        : '未披露';

  const locationParts = [facility?.country, facility?.region].filter(Boolean);
  const locationText = locationParts.join(' · ');

  const announcement = String(facility?.announcement ?? '').trim();
  const fid = String(extras?.fid ?? '').trim();
  const operation = String(extras?.operation ?? '').trim();
  const fate = String(extras?.fateOfCarbon ?? '').trim();

  const backButtonHtml = backToStoryLabel
    ? `<button type="button" data-inspector-back-story class="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900 dark:text-teal-300 dark:hover:text-teal-200 cursor-pointer">&larr; ${escapeHtml(backToStoryLabel)}</button>`
    : '';

  const hubBlock = facility?.hub
    ? `<div class="fm-card-section">
        <div class="fm-section-kicker">${isEn ? 'Shared Hub Membership' : '所属共享集群 (Hub)'}</div>
        <div class="mt-1.5 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="truncate text-sm font-bold text-slate-900 dark:text-white">${escapeHtml(facility.hub)}</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400">
              ${
                isEn
                  ? `${hubCount || 1} linked records in dataset`
                  : `数据库中共 ${hubCount || 1} 条同集群记录`
              }
            </div>
          </div>
          <button
            type="button"
            data-focus-hub="${escapeHtml(facility.hub)}"
            class="shrink-0 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-bold text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200 dark:hover:bg-teal-900/70 cursor-pointer"
          >
            ${isEn ? 'Focus hub' : '聚焦集群'}
          </button>
        </div>
      </div>`
    : '';

  const timelineSteps = [
    {
      label: isEn ? 'Announced' : '项目启动',
      value: announcement || '—',
      active: Boolean(announcement),
    },
    {
      label: 'FID',
      value: fid || '—',
      active: Boolean(fid),
    },
    {
      label: isEn ? 'Operation' : '计划/投运',
      value: operation || '—',
      active: Boolean(operation),
    },
  ];

  const timelineHtml = `<div class="fm-card-section">
    <div class="fm-section-kicker">${isEn ? 'Recorded Milestones' : '记录时间节点'}</div>
    <div class="mt-2 grid grid-cols-3 gap-2">
      ${timelineSteps
        .map(
          (
            step
          ) => `<div class="rounded-lg border ${step.active ? 'border-slate-200 bg-slate-50/80 dark:border-slate-700/80 dark:bg-slate-800/60' : 'border-dashed border-slate-200/80 bg-transparent dark:border-slate-800'} px-2.5 py-2">
          <div class="text-[10px] font-semibold text-slate-400">${escapeHtml(step.label)}</div>
          <div class="mt-0.5 text-xs font-bold tabular-nums ${step.active ? 'text-slate-900 dark:text-white' : 'text-slate-400'}">${escapeHtml(step.value)}</div>
        </div>`
        )
        .join('')}
    </div>
  </div>`;

  const verifiedItemsHtml =
    verifiedEvidence.length > 0
      ? `<div class="space-y-2">
          ${verifiedEvidence
            .map((ev) => {
              const pHref = `${policyBaseHref}${encodeURIComponent(ev.policyId)}/`;
              const safeSrc = escapeHtml(ev.sourceUrl);
              return `<div class="rounded-xl border border-emerald-200/90 bg-emerald-50/70 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/30">
                <div class="flex items-start justify-between gap-2">
                  <a href="${pHref}" class="text-xs font-bold text-emerald-900 underline decoration-emerald-400/70 underline-offset-2 hover:text-emerald-700 dark:text-emerald-200 dark:hover:text-emerald-100">${escapeHtml(ev.policyTitle)}</a>
                  <span class="shrink-0 rounded bg-emerald-600/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">${isEn ? 'Verified' : '已核验'}</span>
                </div>
                <p class="mt-1.5 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">${escapeHtml(ev.evidence)}</p>
                <div class="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                  <span>${ev.updatedAt ? escapeHtml(ev.updatedAt) : ''}</span>
                  <a href="${safeSrc}" target="_blank" rel="noopener noreferrer" class="font-semibold text-teal-700 hover:underline dark:text-teal-300">${isEn ? 'Official source' : '官方出处'} &#8599;</a>
                </div>
              </div>`;
            })
            .join('')}
        </div>`
      : `<p class="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">${
          isEn
            ? 'No project-specific direct policy evidence verified yet.'
            : '暂未收录经人工核验的项目级直接政策证据。'
        }</p>`;

  const jurisdictionalNote =
    jurisdictionalPolicyCount > 0
      ? `<div class="mt-2.5 flex items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
          <span>${
            isEn
              ? `Jurisdictional context: ${jurisdictionalPolicyCount} policies`
              : `同国制度背景：${jurisdictionalPolicyCount} 项政策记录`
          }</span>
          <span class="text-[10px] text-slate-400">${isEn ? 'Context only' : '非直接资助证明'}</span>
        </div>`
      : '';

  return `<div class="fm-inspector-body" data-inspector-facility="${safeId}">
    ${backButtonHtml}
    <div class="flex items-start justify-between gap-3">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <span class="h-2 w-2 rounded-full" style="background:${statusColor}"></span>
          ${escapeHtml(facility?.status ?? '')}
        </span>
        ${
          facility?.type
            ? `<span class="rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:bg-teal-950/60 dark:text-teal-300">${escapeHtml(facility.type)}</span>`
            : ''
        }
        <span class="rounded-md border px-2 py-0.5 text-[10px] font-semibold ${precision.toneClass}" title="${escapeHtml(precision.note)}">${escapeHtml(precision.label)}</span>
      </div>
      <button
        type="button"
        data-panel-close
        class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
        aria-label="${isEn ? 'Close facility panel' : '关闭设施详情卡片'}"
      >&times;</button>
    </div>

    <h3 class="mt-3 text-lg font-extrabold leading-snug text-slate-900 dark:text-white">
      ${escapeHtml(facility?.name ?? '')}
    </h3>
    ${
      locationText
        ? `<p class="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">${escapeHtml(locationText)}</p>`
        : ''
    }
    <p class="mt-1.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">${escapeHtml(precision.note)}</p>

    <div class="mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
      <div>
        <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">${isEn ? 'Recorded Capacity' : '项目记录能力'}</div>
        <div class="mt-0.5 text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
          ${displayCap > 0 ? `${displayCap} <span class="text-xs font-semibold text-slate-400">Mtpa</span>` : '<span class="text-sm text-slate-400">—</span>'}
        </div>
        <div class="text-[10px] text-slate-500">${escapeHtml(capBasis)}</div>
      </div>
      <div>
        <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">${isEn ? 'Sector & Fate' : '行业与碳去向'}</div>
        <div class="mt-0.5 text-xs font-bold text-slate-800 dark:text-slate-200">${escapeHtml(facility?.sector || (isEn ? 'General' : '通用'))}</div>
        ${fate ? `<div class="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">${escapeHtml(fate)}</div>` : ''}
      </div>
    </div>

    ${hubBlock}
    ${timelineHtml}

    <div class="fm-card-section">
      <div class="mb-2 flex items-center justify-between gap-2">
        <span class="fm-section-kicker">${isEn ? 'Policy Associations' : '政策关联（证据分层）'}</span>
        ${
          verifiedEvidence.length > 0
            ? `<span class="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">${verifiedEvidence.length} ${isEn ? 'direct' : '条直接证据'}</span>`
            : ''
        }
      </div>
      ${verifiedItemsHtml}
      ${jurisdictionalNote}
    </div>

    <div class="mt-4 flex items-center gap-2 pt-3 border-t border-slate-200/80 dark:border-slate-800">
      <a
        href="${detailHref}"
        class="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#07324f] px-3.5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#086d68] dark:bg-teal-600 dark:hover:bg-teal-500"
      >
        ${isEn ? 'Open Full Passport' : '查看完整项目页'} &rarr;
      </a>
      <button
        type="button"
        data-copy-view-link
        class="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-teal-500 hover:text-teal-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-400 cursor-pointer"
        title="${isEn ? 'Copy direct link to this map view' : '复制本视角直达链接'}"
      >
        ${isEn ? 'Copy link' : '复制链接'}
      </button>
    </div>
  </div>`;
}

/**
 * Renders the Guided Storymapping panel inside the unified map side drawer.
 *
 * @param {Record<string, any>} story
 * @param {number} stepIndex
 * @param {{
 *   lang?: 'zh' | 'en',
 *   allStories?: ReadonlyArray<Record<string, any>>,
 *   spotlightFacilities?: Array<Record<string, any>>,
 *   evidenceRefsResolved?: Array<Record<string, any>>,
 *   matchedCount?: number,
 *   siteBase?: string,
 * }} [options]
 */
export function renderStoryPanelHtml(
  story,
  stepIndex,
  {
    lang = 'zh',
    allStories = [],
    spotlightFacilities = [],
    evidenceRefsResolved = [],
    matchedCount = 0,
    siteBase = '',
  } = {}
) {
  const isEn = lang === 'en';
  const step = story.steps[stepIndex] ?? story.steps[0];
  const total = story.steps.length;
  const cleanBase = String(siteBase || '').replace(/\/$/, '');
  const policyBaseHref = `${cleanBase}/${isEn ? 'en/policy' : 'policy'}/`;

  const storyTabsHtml = allStories
    .map((s) => {
      const active = s.id === story.id;
      return `<button
        type="button"
        data-story-select="${escapeHtml(s.id)}"
        class="rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
          active
            ? 'bg-[#07324f] text-white dark:bg-teal-500 dark:text-slate-950'
            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
        }"
        aria-pressed="${active ? 'true' : 'false'}"
      >${escapeHtml(isEn ? s.shortLabel.en : s.shortLabel.zh)}</button>`;
    })
    .join('');

  const progressDotsHtml = story.steps
    .map((s, idx) => {
      const active = idx === stepIndex;
      return `<button
        type="button"
        data-story-step="${idx}"
        class="h-1.5 flex-1 rounded-full transition-all cursor-pointer ${
          active
            ? 'bg-teal-600 dark:bg-teal-400'
            : idx < stepIndex
              ? 'bg-teal-600/35 dark:bg-teal-400/35'
              : 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600'
        }"
        aria-label="${escapeHtml(`${isEn ? 'Step' : '第'} ${idx + 1}: ${isEn ? s.title.en : s.title.zh}`)}"
        aria-current="${active ? 'step' : 'false'}"
      ></button>`;
    })
    .join('');

  const spotlightChipsHtml =
    spotlightFacilities.length > 0
      ? `<div class="fm-card-section">
          <div class="fm-section-kicker">${isEn ? 'Featured Facilities (Click to Inspect)' : '本节聚焦设施（点击查看迷你护照）'}</div>
          <div class="mt-2 flex flex-wrap gap-1.5">
            ${spotlightFacilities
              .map(
                (f) => `<button
                  type="button"
                  data-story-inspect-facility="${escapeHtml(String(f.id))}"
                  class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-teal-500 hover:bg-teal-50/70 hover:text-teal-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-400 dark:hover:text-teal-200 cursor-pointer"
                >
                  <span class="h-1.5 w-1.5 rounded-full" style="background:${statusColorForCategory(classifyFacilityStatusCategory(f.status))}"></span>
                  <span class="max-w-[180px] truncate">${escapeHtml(f.name)}</span>
                </button>`
              )
              .join('')}
          </div>
        </div>`
      : '';

  const evidenceBlockHtml =
    evidenceRefsResolved.length > 0
      ? `<div class="fm-card-section">
          <div class="fm-section-kicker">${isEn ? 'Verified Policy Citations' : '本节已核验政策依据'}</div>
          <div class="mt-2 space-y-1.5">
            ${evidenceRefsResolved
              .map(
                (
                  ev
                ) => `<div class="flex items-center justify-between gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/60 px-2.5 py-1.5 text-[11px] dark:border-emerald-800/60 dark:bg-emerald-950/30">
                  <div class="min-w-0">
                    <a href="${policyBaseHref}${encodeURIComponent(ev.policyId)}/" class="block truncate font-bold text-emerald-900 hover:underline dark:text-emerald-200">${escapeHtml(ev.policyTitle)}</a>
                    ${
                      ev.facilityName
                        ? `<div class="truncate text-[10px] text-emerald-800/75 dark:text-emerald-300/80">${escapeHtml(ev.facilityName)}</div>`
                        : ''
                    }
                  </div>
                  <a href="${escapeHtml(ev.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="shrink-0 font-semibold text-teal-700 hover:underline dark:text-teal-300">${isEn ? 'Source' : '原文'} &#8599;</a>
                </div>`
              )
              .join('')}
          </div>
        </div>`
      : '';

  const caveatHtml = step.caveat
    ? `<div class="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
        <span class="font-bold">${isEn ? 'Method & Precision Note: ' : '口径与精度提示：'}</span>${escapeHtml(isEn ? step.caveat.en : step.caveat.zh)}
      </div>`
    : '';

  return `<div class="fm-story-body">
    <div class="flex items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-1.5">${storyTabsHtml}</div>
      <button
        type="button"
        data-story-exit
        class="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
        title="${isEn ? 'Exit guided story and return to free exploration' : '退出导览，返回自由探索'}"
      >${isEn ? 'Exit' : '退出'} &times;</button>
    </div>

    <div class="mt-3 flex items-center gap-1.5" role="tablist" aria-label="${isEn ? 'Story chapters' : '导览章节进度'}">
      ${progressDotsHtml}
    </div>

    <div class="mt-3 flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-teal-700 dark:text-teal-300">
      <span>${escapeHtml(isEn ? step.kicker.en : step.kicker.zh)}</span>
      <span class="tabular-nums text-slate-400">${stepIndex + 1} / ${total}</span>
    </div>

    <h3 class="mt-1.5 text-base font-extrabold leading-snug text-slate-900 dark:text-white">
      ${escapeHtml(isEn ? step.title.en : step.title.zh)}
    </h3>

    <p class="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
      ${escapeHtml(isEn ? step.summary.en : step.summary.zh)}
    </p>

    ${caveatHtml}
    ${spotlightChipsHtml}
    ${evidenceBlockHtml}

    <div class="mt-3 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
      <span>${isEn ? `Synced list below: ${matchedCount} facilities` : `下方列表已同步：${matchedCount} 座设施`}</span>
      <button type="button" data-scroll-to-list class="font-semibold text-teal-700 hover:underline dark:text-teal-300 cursor-pointer">${isEn ? 'Jump to list ↓' : '查看列表 ↓'}</button>
    </div>

    <div class="mt-4 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
      <button
        type="button"
        data-story-prev
        ${stepIndex <= 0 ? 'disabled' : ''}
        class="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-teal-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
      >&larr; ${isEn ? 'Previous' : '上一章'}</button>
      <button
        type="button"
        data-story-next
        ${stepIndex >= total - 1 ? 'disabled' : ''}
        class="inline-flex items-center gap-1 rounded-xl bg-[#07324f] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#086d68] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
      >${isEn ? 'Next chapter' : '下一章'} &rarr;</button>
    </div>
  </div>`;
}
