import type * as MapLibre from 'maplibre-gl';
import { t as translateUi } from '../i18n/ui.ts';
import type { UiKey } from '../i18n/ui.ts';
import {
  MAP_STORIES,
  getMapStoryStep,
  type MapStory,
} from '../data/mapStories.ts';
import { fetchCachedJson } from '../lib/cachedJsonFetch.ts';
import { hasRenderableCoordinates } from '../lib/dataIndexCore.mjs';
import { classifyFacilityStatusCategory } from '../lib/facilityListQuery.mjs';
import {
  STATUS_COLORS_HEX,
  buildFacilitiesGeoJson,
  computeMapLibreBounds,
  computeSafeMaxZoomForPrecision,
  renderHoverTooltipHtml,
  renderInspectorCardHtml,
  renderStoryPanelHtml,
} from '../lib/facilityWorkspaceState.mjs';
import { escapeHtml } from '../lib/html.mjs';
import type {
  FacilitiesEvidencePayload,
  VerifiedFacilityEvidenceEntry,
} from '../pages/api/facilities-evidence.[lang].json.ts';
import {
  WORKSPACE_COMMAND_EVENT,
  WORKSPACE_STATE_EVENT,
  dispatchWorkspaceCommand,
  getLatestWorkspaceSnapshot,
  publishFacilityCoords,
  type StatusCategoryKey,
  type WorkspaceCommandDetail,
  type WorkspaceSnapshot,
} from './facilityWorkspaceBus.ts';

export interface MapFacility {
  id: string | number;
  name: string;
  coordinates: [number, number] | null;
  precision: string;
  status: string;
  estimatedCapacity: number | null;
  announcedCapacityMax: number | null;
  type: string;
}

export interface EnrichedMapFacility extends MapFacility {
  country: string;
  region: string;
  sector: string;
  hub: string;
  announcement: string;
  partners: string;
  operator: string;
  phase: string;
}

export type MarkerStatusCategory = StatusCategoryKey;

let activeMapObserver: IntersectionObserver | null = null;
let activeMapAbort: AbortController | null = null;
let activeMapCleanup: (() => void) | null = null;

export function classifyFacilityMarkerStatus(status: string): {
  color: string;
  category: MarkerStatusCategory;
} {
  const category = classifyFacilityStatusCategory(
    status
  ) as MarkerStatusCategory;
  return {
    color: STATUS_COLORS_HEX[category] || STATUS_COLORS_HEX.inactive,
    category,
  };
}

export function markerVisualStyle(precision: string): {
  opacity: number;
  borderWidth: string;
} {
  const opacity =
    precision === 'exact' ? 1.0 : precision === 'state' ? 0.7 : 0.4;
  const borderWidth = precision === 'exact' ? '2.5px' : '1.5px';
  return { opacity, borderWidth };
}

export function getCartoStyleUrl(dark: boolean): string {
  return dark
    ? 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'
    : 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
}

export function getEsriTileUrl(dark: boolean): string {
  return dark
    ? 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
}

export function buildEsriRasterFallbackStyle(
  dark: boolean
): MapLibre.StyleSpecification {
  return {
    version: 8,
    sources: {
      'esri-canvas': {
        type: 'raster',
        tiles: [getEsriTileUrl(dark)],
        tileSize: 256,
        attribution:
          'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, FAO, NOAA, USGS',
      },
    },
    layers: [
      {
        id: 'esri-canvas-layer',
        type: 'raster',
        source: 'esri-canvas',
        minzoom: 0,
        maxzoom: 16,
      },
    ],
  };
}

export function renderMapErrorHtml(
  title: string,
  note: string,
  actionLabel: string,
  actionHref: string
): string {
  const safeTitle = escapeHtml(title);
  const safeNote = escapeHtml(note);
  const safeActionLabel = escapeHtml(actionLabel);
  const safeActionHref = escapeHtml(actionHref);
  return `
      <div class="flex flex-col items-center justify-center h-full min-h-[320px] gap-3 text-center p-8">
        <div class="text-2xl" aria-hidden="true">⚠️</div>
        <p class="font-bold text-slate-900 dark:text-white">${safeTitle}</p>
        ${safeNote ? `<p class="text-sm text-slate-500 dark:text-slate-400 max-w-md">${safeNote}</p>` : ''}
        <a
          href="${safeActionHref}"
          class="mt-2 px-4 py-2 bg-[#07324f] text-white rounded-xl text-sm font-bold hover:bg-[#086d68] transition-colors"
        >
          ${safeActionLabel}
        </a>
      </div>`;
}

export function renderFacilityPopupHtml(
  facility: MapFacility,
  opts: { directoryHref: string; t: (key: UiKey) => string }
): string {
  const { directoryHref, t } = opts;
  const displayCap =
    facility.estimatedCapacity || facility.announcedCapacityMax || 0;
  const safeName = escapeHtml(facility.name);
  const safeType = escapeHtml(facility.type);
  const safeStatus = escapeHtml(facility.status);
  const safeId = encodeURIComponent(String(facility.id));
  const safeDirectoryHref = escapeHtml(directoryHref);

  const safePrecision = escapeHtml(facility.precision);
  const precisionValue =
    safePrecision === 'exact'
      ? t('map.popup.precision.exact')
      : safePrecision === 'state'
        ? t('map.popup.precision.state')
        : t('map.popup.precision.country');
  const precisionLabel = escapeHtml(
    `${t('map.popup.precision.label')}: ${precisionValue}`
  );
  const detailsLabel = escapeHtml(t('map.popup.details'));

  return `
        <div class="p-1 min-w-[180px]">
          <div class="flex justify-between items-start mb-1">
            <div class="text-[9px] font-black text-teal-700 uppercase">${safeType}</div>
            <div class="text-[8px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-1 rounded">${precisionLabel}</div>
          </div>
          <div class="text-sm font-black text-slate-900 dark:text-white mb-2">${safeName}</div>
          <div class="text-xs font-bold text-slate-500">${displayCap} Mtpa | ${safeStatus}</div>
          <a href="${safeDirectoryHref}${safeId}/" class="block mt-3 text-center py-1.5 bg-slate-900 text-white text-[9px] font-black uppercase rounded-lg transition-transform hover:scale-[1.02]">${detailsLabel}</a>
        </div>
      `;
}

function isWebGlSupported(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGL2RenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

async function resolveMapStyle(
  dark: boolean
): Promise<string | MapLibre.StyleSpecification> {
  const primary = getCartoStyleUrl(dark);
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(primary, {
      method: 'GET',
      mode: 'cors',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as MapLibre.StyleSpecification;
      if (json && typeof json === 'object' && Array.isArray(json.layers)) {
        return json;
      }
    }
  } catch {
    // Fall through to raster fallback inside MapLibre GL
  }
  return buildEsriRasterFallbackStyle(dark);
}

export async function initFacilityMap(): Promise<void> {
  const mapShell = document.querySelector(
    '.facility-map-container'
  ) as HTMLElement | null;
  const mapNode = document.getElementById('map');
  if (
    !mapShell ||
    !mapNode ||
    mapNode.dataset.mapReady === '1' ||
    mapNode.dataset.mapLoading === '1'
  ) {
    return;
  }

  mapNode.dataset.mapLoading = '1';

  const lang = mapShell.dataset.lang === 'en' ? 'en' : 'zh';
  const isEn = lang === 'en';
  const siteBase = (mapShell.dataset.siteBase || '').replace(/\/$/, '');
  const mapUrl =
    mapShell.dataset.mapUrl || `${siteBase}/api/facilities-map.${lang}.json`;
  const listUrl =
    mapShell.dataset.listUrl || `${siteBase}/api/facilities-list.${lang}.json`;
  const evidenceUrl =
    mapShell.dataset.evidenceUrl ||
    `${siteBase}/api/facilities-evidence.${lang}.json`;
  const directoryHref = `${siteBase}/${isEn ? 'en/facilities' : 'facilities'}/#facility-grid`;
  const t = (key: UiKey) => translateUi(lang, key);

  const sidePanel = document.getElementById('map-side-panel');
  const sidePanelContent = document.getElementById('map-side-panel-content');
  const searchAreaBtn = document.getElementById(
    'map-search-area-btn'
  ) as HTMLButtonElement | null;
  const liveRegion = document.getElementById('map-live-region');

  const announce = (msg: string) => {
    if (liveRegion) liveRegion.textContent = msg;
  };

  if (!isWebGlSupported()) {
    mapNode.dataset.mapLoading = '';
    const loader = document.getElementById('map-loader');
    if (loader) loader.style.display = 'none';
    mapShell.innerHTML = renderMapErrorHtml(
      isEn
        ? 'Interactive WebGL map unavailable'
        : '当前浏览器不支持 WebGL 地图',
      isEn
        ? 'Your browser environment does not expose WebGL. The full facility directory and filters below remain 100% functional.'
        : '当前运行环境未启用 WebGL。下方的完整设施列表与全部筛选功能不受影响，可正常使用。',
      t('map.error.action'),
      directoryHref
    );
    return;
  }

  activeMapCleanup?.();
  activeMapAbort?.abort();
  const abortController = new AbortController();
  activeMapAbort = abortController;
  const { signal } = abortController;

  try {
    const mapPayloadPromise = fetchCachedJson<unknown>(mapUrl)
      .then((data) => {
        if (!Array.isArray(data)) {
          throw new Error('Facility map payload is not an array.');
        }
        return { ok: true as const, items: data as MapFacility[] };
      })
      .catch((parseError) => {
        console.warn(
          'Facility map payload could not be loaded; rendering an error state.',
          parseError
        );
        return { ok: false as const, items: [] as MapFacility[] };
      });

    const listPayloadPromise = fetchCachedJson<unknown>(listUrl)
      .then((data) =>
        Array.isArray(data) ? (data as Record<string, unknown>[]) : []
      )
      .catch(() => [] as Record<string, unknown>[]);

    const evidencePayloadPromise = fetchCachedJson<FacilitiesEvidencePayload>(
      evidenceUrl
    ).catch(
      (): FacilitiesEvidencePayload => ({
        verifiedByFacility: {},
        jurisdictionalCountByCountry: {},
        extrasByFacility: {},
      })
    );

    const isDarkInitially = document.documentElement.classList.contains('dark');

    const [
      maplibreModule,
      mapResult,
      listItemsRaw,
      evidencePayload,
      initialStyle,
    ] = await Promise.all([
      import('maplibre-gl'),
      mapPayloadPromise,
      listPayloadPromise,
      evidencePayloadPromise,
      resolveMapStyle(isDarkInitially),
    ]);

    if (signal.aborted || !document.body.contains(mapNode)) return;

    if (!mapResult.ok) {
      mapShell.innerHTML = renderMapErrorHtml(
        t('map.error.title'),
        t('map.error.note'),
        t('map.error.action'),
        directoryHref
      );
      return;
    }

    const listById = new Map<string, Record<string, unknown>>();
    const hubCounts = new Map<string, number>();
    for (const item of listItemsRaw) {
      const id = String(item.id ?? '');
      if (id) listById.set(id, item);
      const hub = String(item.hub ?? '').trim();
      if (hub) {
        const key = hub.toLowerCase();
        hubCounts.set(key, (hubCounts.get(key) ?? 0) + 1);
      }
    }

    const enrichedById = new Map<string, EnrichedMapFacility>();
    const coordsById = new Map<string, [number, number]>();
    const enrichedRecords: EnrichedMapFacility[] = [];

    for (const raw of mapResult.items) {
      const id = String(raw.id);
      const extra = listById.get(id) ?? {};
      const record: EnrichedMapFacility = {
        ...raw,
        id,
        country: String(extra.country ?? ''),
        region: String(extra.region ?? ''),
        sector: String(extra.sector ?? ''),
        hub: String(extra.hub ?? ''),
        announcement: String(extra.announcement ?? ''),
        partners: String(extra.partners ?? ''),
        operator: String(extra.operator ?? ''),
        phase: String(extra.phase ?? ''),
      };
      enrichedRecords.push(record);
      enrichedById.set(id, record);
      if (hasRenderableCoordinates(record.coordinates)) {
        coordsById.set(id, [
          Number(record.coordinates[0]),
          Number(record.coordinates[1]),
        ]);
      }
    }

    publishFacilityCoords(coordsById);

    const evidenceIdSet = new Set<string>(
      Object.keys(evidencePayload.verifiedByFacility || {})
    );

    const maplibregl = maplibreModule;
    const workerUrl = mapShell.dataset.workerUrl;
    if (workerUrl) {
      maplibregl.setWorkerUrl(workerUrl);
    }
    const map = new maplibregl.Map({
      container: mapNode,
      style: initialStyle,
      center: [12, 28],
      zoom: 1.85,
      minZoom: 1.2,
      maxZoom: 14,
      attributionControl: { compact: true },
      cooperativeGestures: false,
    });

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      'top-left'
    );

    const hoverPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
      className: 'fm-maplibre-hover-popup',
    });

    let currentSnapshot: WorkspaceSnapshot | null =
      getLatestWorkspaceSnapshot();
    let hoveredFacilityId: string | null = null;
    let peekingFacilityInStoryId: string | null = null;
    let programmaticMove = false;
    let styleReady = false;

    const getSpotlightSet = (
      snapshot: WorkspaceSnapshot | null
    ): Set<string> => {
      const set = new Set<string>();
      if (snapshot?.storyId) {
        const resolved = getMapStoryStep(snapshot.storyId, snapshot.storyStep);
        if (resolved) {
          for (const id of resolved.step.spotlightIds) set.add(String(id));
        }
      }
      if (snapshot?.selectedFacilityId) {
        set.add(String(snapshot.selectedFacilityId));
      }
      if (peekingFacilityInStoryId) {
        set.add(String(peekingFacilityInStoryId));
      }
      if (hoveredFacilityId) {
        set.add(String(hoveredFacilityId));
      }
      return set;
    };

    const computeLayerCollections = (snapshot: WorkspaceSnapshot | null) => {
      const matchedSet = snapshot
        ? new Set(snapshot.matchedIds.map(String))
        : null;
      const isFiltered = Boolean(snapshot?.isFiltered);
      const spotlightSet = getSpotlightSet(snapshot);
      const selectedId =
        peekingFacilityInStoryId || snapshot?.selectedFacilityId || null;

      const activeRecords = matchedSet
        ? enrichedRecords.filter((r) => matchedSet.has(String(r.id)))
        : enrichedRecords;
      const bgRecords =
        isFiltered && matchedSet
          ? enrichedRecords.filter((r) => !matchedSet.has(String(r.id)))
          : [];
      const spotlightRecords =
        spotlightSet.size > 0
          ? enrichedRecords.filter((r) => spotlightSet.has(String(r.id)))
          : [];

      const activeGeo = buildFacilitiesGeoJson(activeRecords, {
        matchedIds: matchedSet,
        spotlightIds: spotlightSet,
        selectedId,
        evidenceIds: evidenceIdSet,
      });
      const bgGeo = buildFacilitiesGeoJson(bgRecords, {
        matchedIds: matchedSet,
        spotlightIds: spotlightSet,
        selectedId,
        evidenceIds: evidenceIdSet,
      });
      const spotlightGeo = buildFacilitiesGeoJson(spotlightRecords, {
        matchedIds: matchedSet,
        spotlightIds: spotlightSet,
        selectedId,
        evidenceIds: evidenceIdSet,
      });

      return { activeRecords, activeGeo, bgGeo, spotlightGeo };
    };

    const syncSources = () => {
      if (!styleReady) return;
      const { activeGeo, bgGeo, spotlightGeo } =
        computeLayerCollections(currentSnapshot);
      const bgSrc = map.getSource('facilities-bg') as
        | MapLibre.GeoJSONSource
        | undefined;
      const activeSrc = map.getSource('facilities-active') as
        | MapLibre.GeoJSONSource
        | undefined;
      const spotSrc = map.getSource('facilities-spotlight') as
        | MapLibre.GeoJSONSource
        | undefined;

      bgSrc?.setData(
        bgGeo as unknown as Parameters<MapLibre.GeoJSONSource['setData']>[0]
      );
      activeSrc?.setData(
        activeGeo as unknown as Parameters<MapLibre.GeoJSONSource['setData']>[0]
      );
      spotSrc?.setData(
        spotlightGeo as unknown as Parameters<
          MapLibre.GeoJSONSource['setData']
        >[0]
      );
    };

    const updateLegendVisuals = (snapshot: WorkspaceSnapshot | null) => {
      const activeCats = snapshot?.statusCategories
        ? new Set(snapshot.statusCategories)
        : null;
      mapShell
        .querySelectorAll<HTMLButtonElement>('.legend-item[data-filter]')
        .forEach((btn) => {
          const cat = btn.dataset.filter as MarkerStatusCategory | undefined;
          if (!cat) return;
          const isEnabled = !activeCats || activeCats.has(cat);
          btn.classList.toggle('disabled', !isEnabled);
          btn.setAttribute('aria-pressed', isEnabled ? 'true' : 'false');
        });
    };

    const openSidePanel = (html: string, mode: 'inspector' | 'story') => {
      if (!sidePanel || !sidePanelContent) return;
      sidePanelContent.innerHTML = html;
      sidePanel.dataset.panelMode = mode;
      sidePanel.classList.remove('hidden');
      mapShell.dataset.panelOpen = '1';
      requestAnimationFrame(() => map.resize());
    };

    const closeSidePanel = () => {
      if (!sidePanel || !sidePanelContent) return;
      sidePanel.classList.add('hidden');
      sidePanel.dataset.panelMode = '';
      sidePanelContent.innerHTML = '';
      mapShell.dataset.panelOpen = '0';
      requestAnimationFrame(() => map.resize());
    };

    const renderFacilityInspector = (
      facilityId: string,
      opts: { backToStory?: boolean } = {}
    ) => {
      const facility = enrichedById.get(String(facilityId));
      if (!facility) return;
      const verified = evidencePayload.verifiedByFacility[facility.id] ?? [];
      const jurisdictionalCount =
        evidencePayload.jurisdictionalCountByCountry[facility.country] ?? 0;
      const extras = evidencePayload.extrasByFacility[facility.id] ?? null;
      const hubCount = facility.hub
        ? (hubCounts.get(facility.hub.toLowerCase()) ?? 1)
        : 0;

      const html = renderInspectorCardHtml(facility, {
        lang,
        siteBase,
        hubCount,
        extras,
        verifiedEvidence: verified,
        jurisdictionalPolicyCount: jurisdictionalCount,
        backToStoryLabel: opts.backToStory
          ? isEn
            ? 'Back to story chapter'
            : '返回导览章节'
          : '',
      });
      openSidePanel(html, 'inspector');
      announce(
        isEn
          ? `Inspecting facility ${facility.name}`
          : `正在查看设施：${facility.name}`
      );
    };

    const renderActiveStory = (snapshot: WorkspaceSnapshot) => {
      if (!snapshot.storyId) return;
      const resolved = getMapStoryStep(snapshot.storyId, snapshot.storyStep);
      if (!resolved) return;
      const { story, step, index } = resolved;

      const spotlightFacilities = step.spotlightIds
        .map((id) => enrichedById.get(String(id)))
        .filter((f): f is EnrichedMapFacility => Boolean(f));

      const seenPolicies = new Set<string>();
      const evidenceRefsResolved: Array<
        VerifiedFacilityEvidenceEntry & {
          facilityId?: string;
          facilityName?: string;
        }
      > = [];
      for (const ref of step.evidenceRefs ?? []) {
        const list =
          evidencePayload.verifiedByFacility[String(ref.facilityId)] ?? [];
        const match = list.find((ev) => ev.policyId === ref.policyId);
        if (
          match &&
          !seenPolicies.has(`${match.policyId}::${ref.facilityId}`)
        ) {
          seenPolicies.add(`${match.policyId}::${ref.facilityId}`);
          const fac = enrichedById.get(String(ref.facilityId));
          evidenceRefsResolved.push({
            ...match,
            facilityId: String(ref.facilityId),
            facilityName: fac?.name ?? String(ref.facilityId),
          });
        }
      }

      const html = renderStoryPanelHtml(story, index, {
        lang,
        allStories: MAP_STORIES as unknown as MapStory[],
        spotlightFacilities,
        evidenceRefsResolved,
        matchedCount: snapshot.matchedCount,
        siteBase,
      });
      openSidePanel(html, 'story');
      announce(
        isEn
          ? `Story chapter ${index + 1}: ${step.title.en}`
          : `导览第 ${index + 1} 章：${step.title.zh}`
      );
    };

    const syncSidePanel = (snapshot: WorkspaceSnapshot | null) => {
      if (!snapshot) return;
      if (snapshot.storyId) {
        if (peekingFacilityInStoryId) {
          renderFacilityInspector(peekingFacilityInStoryId, {
            backToStory: true,
          });
        } else {
          renderActiveStory(snapshot);
        }
        return;
      }
      peekingFacilityInStoryId = null;
      if (snapshot.selectedFacilityId) {
        renderFacilityInspector(snapshot.selectedFacilityId);
        return;
      }
      closeSidePanel();
    };

    const flyToFacility = (facilityId: string) => {
      const rec = enrichedById.get(String(facilityId));
      if (!rec || !hasRenderableCoordinates(rec.coordinates)) return;
      const maxZ = computeSafeMaxZoomForPrecision([rec.precision]);
      const targetZoom = Math.min(maxZ, rec.precision === 'exact' ? 8.5 : 6.2);
      programmaticMove = true;
      map.flyTo({
        center: [Number(rec.coordinates[1]), Number(rec.coordinates[0])],
        zoom: Math.max(map.getZoom(), targetZoom),
        duration: 850,
        essential: true,
      });
      if (searchAreaBtn) searchAreaBtn.classList.add('hidden');
    };

    const applyCameraForSnapshot = (snapshot: WorkspaceSnapshot) => {
      if (!styleReady) return;

      if (snapshot.cameraIntent === 'story' && snapshot.storyId) {
        const resolved = getMapStoryStep(snapshot.storyId, snapshot.storyStep);
        if (resolved) {
          programmaticMove = true;
          map.flyTo({
            center: resolved.step.camera.center,
            zoom: Math.min(
              resolved.step.camera.zoom,
              resolved.step.camera.maxZoom
            ),
            duration: 950,
            essential: true,
          });
          if (searchAreaBtn) searchAreaBtn.classList.add('hidden');
        }
        return;
      }

      if (snapshot.cameraIntent === 'focus' && snapshot.selectedFacilityId) {
        flyToFacility(snapshot.selectedFacilityId);
        return;
      }

      if (snapshot.cameraIntent === 'fit') {
        const matchedSet = new Set(snapshot.matchedIds.map(String));
        const targets = enrichedRecords.filter(
          (r) =>
            matchedSet.has(String(r.id)) &&
            hasRenderableCoordinates(r.coordinates)
        );
        if (targets.length === 0) return;
        if (targets.length === 1) {
          flyToFacility(String(targets[0].id));
          return;
        }
        const bounds = computeMapLibreBounds(
          targets.map((r) => r.coordinates as [number, number])
        );
        if (!bounds) return;
        const maxZoom = computeSafeMaxZoomForPrecision(
          targets.map((r) => r.precision)
        );
        const rightPad = mapShell.dataset.panelOpen === '1' ? 380 : 48;
        programmaticMove = true;
        map.fitBounds(bounds as MapLibre.LngLatBoundsLike, {
          padding: {
            top: 48,
            bottom: 56,
            left: 48,
            right: Math.min(rightPad, Math.floor(mapNode.clientWidth * 0.45)),
          },
          maxZoom,
          duration: 750,
        });
        if (searchAreaBtn) searchAreaBtn.classList.add('hidden');
      }
    };

    const addOverlayLayers = () => {
      const dark = document.documentElement.classList.contains('dark');
      const styleSpec = map.getStyle();
      const hasGlyphs = Boolean(styleSpec && styleSpec.glyphs);
      const { activeGeo, bgGeo, spotlightGeo } =
        computeLayerCollections(currentSnapshot);

      if (!map.getSource('facilities-bg')) {
        map.addSource('facilities-bg', {
          type: 'geojson',
          data: bgGeo as unknown as MapLibre.GeoJSONSourceSpecification['data'],
        });
      }

      if (!map.getSource('facilities-active')) {
        map.addSource('facilities-active', {
          type: 'geojson',
          data: activeGeo as unknown as MapLibre.GeoJSONSourceSpecification['data'],
          cluster: true,
          clusterMaxZoom: 9,
          clusterRadius: 42,
        });
      }

      if (!map.getSource('facilities-spotlight')) {
        map.addSource('facilities-spotlight', {
          type: 'geojson',
          data: spotlightGeo as unknown as MapLibre.GeoJSONSourceSpecification['data'],
        });
      }

      // 1. Dimmed global background points during filtered / story states
      if (!map.getLayer('facilities-bg-points')) {
        map.addLayer({
          id: 'facilities-bg-points',
          type: 'circle',
          source: 'facilities-bg',
          paint: {
            'circle-radius': 3.2,
            'circle-color': dark ? '#64748b' : '#94a3b8',
            'circle-opacity': dark ? 0.22 : 0.16,
          },
        });
      }

      // 2. Active clustered circles
      if (!map.getLayer('facilities-clusters')) {
        map.addLayer({
          id: 'facilities-clusters',
          type: 'circle',
          source: 'facilities-active',
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': [
              'step',
              ['get', 'point_count'],
              dark ? '#0f766e' : '#087f79',
              15,
              dark ? '#0b5578' : '#07324f',
              60,
              dark ? '#07324f' : '#052439',
            ],
            'circle-radius': [
              'step',
              ['get', 'point_count'],
              14,
              10,
              17,
              40,
              21,
              120,
              26,
            ],
            'circle-stroke-width': 2,
            'circle-stroke-color': dark
              ? 'rgba(223,244,241,0.35)'
              : 'rgba(255,255,255,0.85)',
            'circle-opacity': 0.92,
          },
        });
      }

      if (hasGlyphs && !map.getLayer('facilities-cluster-count')) {
        map.addLayer({
          id: 'facilities-cluster-count',
          type: 'symbol',
          source: 'facilities-active',
          filter: ['has', 'point_count'],
          layout: {
            'text-field': ['get', 'point_count_abbreviated'],
            'text-font': ['Open Sans Bold', 'Noto Sans Regular'],
            'text-size': 11,
          },
          paint: {
            'text-color': '#ffffff',
          },
        });
      }

      // 3. Unclustered active facility points (radius by capacity, opacity by precision)
      if (!map.getLayer('facilities-unclustered')) {
        map.addLayer({
          id: 'facilities-unclustered',
          type: 'circle',
          source: 'facilities-active',
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-color': ['get', 'color'],
            'circle-radius': ['get', 'radius'],
            'circle-opacity': [
              'match',
              ['get', 'precision'],
              'exact',
              0.95,
              'state',
              0.78,
              0.55,
            ],
            'circle-stroke-width': [
              'case',
              ['get', 'hasEvidence'],
              2.5,
              ['==', ['get', 'precision'], 'exact'],
              2,
              1.2,
            ],
            'circle-stroke-color': [
              'case',
              ['get', 'hasEvidence'],
              '#052439',
              dark ? '#0b2030' : '#ffffff',
            ],
          },
        });
      }

      // 4. Precision uncertainty halo for approximate spotlight/selected markers
      if (!map.getLayer('facilities-precision-ring')) {
        map.addLayer({
          id: 'facilities-precision-ring',
          type: 'circle',
          source: 'facilities-spotlight',
          filter: ['!=', ['get', 'precision'], 'exact'],
          paint: {
            'circle-radius': 22,
            'circle-color': '#f59e0b',
            'circle-opacity': 0.1,
            'circle-stroke-width': 1.5,
            'circle-stroke-color': '#f59e0b',
            'circle-stroke-opacity': 0.55,
          },
        });
      }

      // 5. Spotlight / selected / hovered glow ring
      if (!map.getLayer('facilities-spotlight-halo')) {
        map.addLayer({
          id: 'facilities-spotlight-halo',
          type: 'circle',
          source: 'facilities-spotlight',
          paint: {
            'circle-radius': 14,
            'circle-color': '#14b8a6',
            'circle-opacity': 0.25,
            'circle-stroke-width': 2,
            'circle-stroke-color': '#0d9488',
          },
        });
      }

      if (!map.getLayer('facilities-spotlight-core')) {
        map.addLayer({
          id: 'facilities-spotlight-core',
          type: 'circle',
          source: 'facilities-spotlight',
          paint: {
            'circle-radius': 7,
            'circle-color': ['get', 'color'],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#ffffff',
          },
        });
      }

      if (hasGlyphs && !map.getLayer('facilities-spotlight-labels')) {
        map.addLayer({
          id: 'facilities-spotlight-labels',
          type: 'symbol',
          source: 'facilities-spotlight',
          layout: {
            'text-field': ['get', 'name'],
            'text-font': [
              'Open Sans Bold',
              'Noto Sans Regular',
              'Noto Sans CJK JP Regular',
            ],
            'text-size': 11,
            'text-offset': [0, 1.35],
            'text-anchor': 'top',
            'text-max-width': 14,
            'text-allow-overlap': false,
          },
          paint: {
            'text-color': dark ? '#f8fafc' : '#07324f',
            'text-halo-color': dark ? '#071724' : '#ffffff',
            'text-halo-width': 1.8,
          },
        });
      }
    };

    const bindMapInteractions = () => {
      map.on(
        'click',
        'facilities-clusters',
        async (ev: MapLibre.MapLayerMouseEvent) => {
          const feature = ev.features?.[0];
          if (!feature) return;
          const clusterId = feature.properties?.cluster_id;
          const src = map.getSource('facilities-active') as
            | MapLibre.GeoJSONSource
            | undefined;
          if (!src || typeof clusterId !== 'number') return;
          try {
            const zoom = await src.getClusterExpansionZoom(clusterId);
            const geom = feature.geometry as { coordinates: [number, number] };
            programmaticMove = true;
            map.easeTo({
              center: geom.coordinates,
              zoom: Math.min(zoom + 0.5, 11),
              duration: 500,
            });
          } catch {
            // ignore cluster expansion errors
          }
        }
      );

      const handlePointClick = (ev: MapLibre.MapLayerMouseEvent) => {
        const feature = ev.features?.[0];
        const facilityId = String(feature?.properties?.id ?? '');
        if (!facilityId) return;
        hoverPopup.remove();
        if (currentSnapshot?.storyId) {
          peekingFacilityInStoryId = facilityId;
          syncSources();
          renderFacilityInspector(facilityId, { backToStory: true });
          flyToFacility(facilityId);
        } else {
          dispatchWorkspaceCommand({
            type: 'select-facility',
            payload: { facilityId },
          });
        }
      };

      map.on('click', 'facilities-unclustered', handlePointClick);
      map.on('click', 'facilities-spotlight-core', handlePointClick);

      const handlePointHover = (ev: MapLibre.MapLayerMouseEvent) => {
        const feature = ev.features?.[0];
        if (!feature) return;
        map.getCanvas().style.cursor = 'pointer';
        const geom = feature.geometry as { coordinates: [number, number] };
        hoverPopup
          .setLngLat(geom.coordinates)
          .setHTML(renderHoverTooltipHtml(feature.properties, lang))
          .addTo(map);
      };

      const clearHover = () => {
        map.getCanvas().style.cursor = '';
        hoverPopup.remove();
      };

      map.on('mouseenter', 'facilities-unclustered', handlePointHover);
      map.on('mouseleave', 'facilities-unclustered', clearHover);
      map.on('mouseenter', 'facilities-spotlight-core', handlePointHover);
      map.on('mouseleave', 'facilities-spotlight-core', clearHover);
      map.on('mouseenter', 'facilities-clusters', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'facilities-clusters', () => {
        map.getCanvas().style.cursor = '';
      });

      map.on('moveend', (ev) => {
        if (programmaticMove) {
          programmaticMove = false;
          return;
        }
        // Only reveal "Filter to this map view" after a genuine user pan/zoom
        if (!ev.originalEvent) return;
        if (searchAreaBtn && !currentSnapshot?.storyId) {
          searchAreaBtn.classList.remove('hidden');
        }
      });
    };

    map.on('load', () => {
      if (signal.aborted) return;
      styleReady = true;
      addOverlayLayers();
      bindMapInteractions();
      syncSources();
      updateLegendVisuals(currentSnapshot);
      syncSidePanel(currentSnapshot);
      if (currentSnapshot && currentSnapshot.cameraIntent !== 'none') {
        applyCameraForSnapshot(currentSnapshot);
      }
      mapNode.dataset.mapReady = '1';
      const loader = document.getElementById('map-loader');
      if (loader) {
        loader.style.opacity = '0';
        window.setTimeout(() => {
          loader.style.display = 'none';
        }, 350);
      }
    });

    // Listen to unified workspace state snapshots
    const handleWorkspaceState = (ev: Event) => {
      const next = (ev as CustomEvent<WorkspaceSnapshot>).detail;
      const storyChanged =
        next.storyId !== currentSnapshot?.storyId ||
        next.storyStep !== currentSnapshot?.storyStep;
      if (storyChanged) {
        peekingFacilityInStoryId = null;
      }
      currentSnapshot = next;
      syncSources();
      updateLegendVisuals(next);
      syncSidePanel(next);
      applyCameraForSnapshot(next);
    };
    window.addEventListener(WORKSPACE_STATE_EVENT, handleWorkspaceState, {
      signal,
    });

    // Listen to direct map-centric commands (card hover, locate button)
    const handleWorkspaceCommand = (ev: Event) => {
      const detail = (ev as CustomEvent<WorkspaceCommandDetail>).detail;
      if (detail.type === 'hover-facility') {
        const nextHover = detail.payload?.facilityId
          ? String(detail.payload.facilityId)
          : null;
        if (nextHover !== hoveredFacilityId) {
          hoveredFacilityId = nextHover;
          syncSources();
        }
      } else if (detail.type === 'locate-facility') {
        const facilityId = String(detail.payload?.facilityId ?? '');
        if (facilityId) {
          if (currentSnapshot?.storyId) {
            peekingFacilityInStoryId = facilityId;
            syncSources();
            renderFacilityInspector(facilityId, { backToStory: true });
          }
          flyToFacility(facilityId);
          mapShell.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    };
    window.addEventListener(WORKSPACE_COMMAND_EVENT, handleWorkspaceCommand, {
      signal,
    });

    // Legend buttons toggle unified status filter
    mapShell
      .querySelectorAll<HTMLButtonElement>('.legend-item[data-filter]')
      .forEach((button) => {
        button.addEventListener(
          'click',
          () => {
            const category = button.dataset.filter as
              | MarkerStatusCategory
              | undefined;
            if (!category) return;
            dispatchWorkspaceCommand({
              type: 'toggle-status-category',
              payload: { category },
            });
          },
          { signal }
        );
      });

    // "Search this area" button applies current map bounds cleanly
    if (searchAreaBtn) {
      searchAreaBtn.addEventListener(
        'click',
        () => {
          const b = map.getBounds();
          dispatchWorkspaceCommand({
            type: 'apply-bounds',
            payload: {
              bounds: [
                Number(b.getWest().toFixed(4)),
                Number(b.getSouth().toFixed(4)),
                Number(b.getEast().toFixed(4)),
                Number(b.getNorth().toFixed(4)),
              ],
            },
          });
          searchAreaBtn.classList.add('hidden');
        },
        { signal }
      );
    }

    // Delegated clicks inside the unified side panel (Inspector + Story controls)
    if (sidePanelContent) {
      sidePanelContent.addEventListener(
        'click',
        (ev) => {
          const target = ev.target as HTMLElement | null;
          if (!target) return;

          const closeBtn = target.closest<HTMLElement>('[data-panel-close]');
          if (closeBtn) {
            if (peekingFacilityInStoryId && currentSnapshot?.storyId) {
              peekingFacilityInStoryId = null;
              syncSources();
              renderActiveStory(currentSnapshot);
            } else {
              dispatchWorkspaceCommand({
                type: 'select-facility',
                payload: { facilityId: null },
              });
            }
            return;
          }

          const backBtn = target.closest<HTMLElement>(
            '[data-inspector-back-story]'
          );
          if (backBtn && currentSnapshot?.storyId) {
            peekingFacilityInStoryId = null;
            syncSources();
            renderActiveStory(currentSnapshot);
            applyCameraForSnapshot({
              ...currentSnapshot,
              cameraIntent: 'story',
            });
            return;
          }

          const focusHubBtn = target.closest<HTMLElement>('[data-focus-hub]');
          if (focusHubBtn) {
            const hubName = focusHubBtn.dataset.focusHub || '';
            if (hubName) {
              peekingFacilityInStoryId = null;
              dispatchWorkspaceCommand({
                type: 'focus-hub',
                payload: { hub: hubName },
              });
            }
            return;
          }

          const copyBtn = target.closest<HTMLButtonElement>(
            '[data-copy-view-link]'
          );
          if (copyBtn) {
            const url = window.location.href;
            navigator.clipboard?.writeText(url).then(
              () => {
                const orig = copyBtn.textContent;
                copyBtn.textContent = isEn ? 'Copied!' : '已复制!';
                window.setTimeout(() => {
                  copyBtn.textContent = orig;
                }, 1400);
              },
              () => {}
            );
            return;
          }

          const storyTab = target.closest<HTMLElement>('[data-story-select]');
          if (storyTab) {
            const storyId = storyTab.dataset.storySelect;
            if (storyId) {
              dispatchWorkspaceCommand({
                type: 'start-story',
                payload: { storyId, step: 0 },
              });
            }
            return;
          }

          const stepDot = target.closest<HTMLElement>('[data-story-step]');
          if (stepDot) {
            const step = Number(stepDot.dataset.storyStep);
            if (Number.isFinite(step)) {
              dispatchWorkspaceCommand({
                type: 'set-story-step',
                payload: { step },
              });
            }
            return;
          }

          if (target.closest('[data-story-prev]') && currentSnapshot) {
            dispatchWorkspaceCommand({
              type: 'set-story-step',
              payload: { step: Math.max(0, currentSnapshot.storyStep - 1) },
            });
            return;
          }

          if (target.closest('[data-story-next]') && currentSnapshot) {
            dispatchWorkspaceCommand({
              type: 'set-story-step',
              payload: { step: currentSnapshot.storyStep + 1 },
            });
            return;
          }

          if (target.closest('[data-story-exit]')) {
            peekingFacilityInStoryId = null;
            dispatchWorkspaceCommand({ type: 'exit-story' });
            return;
          }

          const inspectChip = target.closest<HTMLElement>(
            '[data-story-inspect-facility]'
          );
          if (inspectChip) {
            const fid = inspectChip.dataset.storyInspectFacility;
            if (fid) {
              peekingFacilityInStoryId = fid;
              syncSources();
              renderFacilityInspector(fid, { backToStory: true });
              flyToFacility(fid);
            }
            return;
          }

          if (target.closest('[data-scroll-to-list]')) {
            dispatchWorkspaceCommand({ type: 'scroll-to-list' });
          }
        },
        { signal }
      );
    }

    // Keyboard navigation when Story Mode is active (ArrowLeft / ArrowRight / Escape)
    const handleKeydown = (ev: KeyboardEvent) => {
      if (!currentSnapshot?.storyId) return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        dispatchWorkspaceCommand({
          type: 'set-story-step',
          payload: { step: currentSnapshot.storyStep + 1 },
        });
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        dispatchWorkspaceCommand({
          type: 'set-story-step',
          payload: { step: Math.max(0, currentSnapshot.storyStep - 1) },
        });
      } else if (ev.key === 'Escape') {
        if (peekingFacilityInStoryId) {
          peekingFacilityInStoryId = null;
          syncSources();
          renderActiveStory(currentSnapshot);
        } else {
          dispatchWorkspaceCommand({ type: 'exit-story' });
        }
      }
    };
    window.addEventListener('keydown', handleKeydown, { signal });

    // Theme switching: swap MapLibre style cleanly & reliably re-attach vector layers
    const handleThemeChange = async (event: Event) => {
      const customEv = event as CustomEvent<{ resolved: string }>;
      const nextDark = customEv?.detail?.resolved
        ? customEv.detail.resolved === 'dark'
        : document.documentElement.classList.contains('dark');
      const nextStyle = await resolveMapStyle(nextDark);
      if (signal.aborted) return;
      styleReady = false;
      let reattached = false;
      const reattach = () => {
        if (reattached || signal.aborted) return;
        if (!map.isStyleLoaded() && !map.getStyle()) return;
        reattached = true;
        map.off('styledata', reattach);
        map.off('idle', reattach);
        styleReady = true;
        addOverlayLayers();
        syncSources();
      };
      map.once('style.load', reattach);
      map.on('styledata', reattach);
      map.on('idle', reattach);
      map.setStyle(nextStyle);
    };
    window.addEventListener(
      'ccus:themechange',
      handleThemeChange as EventListener,
      { signal }
    );

    // ResizeObserver keeps WebGL canvas crisp on view switch / panel open / mobile rotate
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (mapNode.clientWidth > 0 && mapNode.clientHeight > 0) {
              map.resize();
            }
          })
        : null;
    resizeObserver?.observe(mapNode);

    const cleanup = () => {
      resizeObserver?.disconnect();
      hoverPopup.remove();
      map.remove();
      mapNode.dataset.mapReady = '';
      mapNode.dataset.mapLoading = '';
    };
    activeMapCleanup = cleanup;

    document.addEventListener(
      'astro:before-swap',
      () => {
        abortController.abort();
        cleanup();
        if (activeMapCleanup === cleanup) activeMapCleanup = null;
      },
      { once: true, signal }
    );
  } catch (error) {
    console.error('Map Init Error:', error);
    mapNode.dataset.mapReady = '';
    mapShell.innerHTML = renderMapErrorHtml(
      t('map.error.fail'),
      isEn
        ? 'The facility list and filters below remain available.'
        : '下方设施列表与全部筛选功能仍可正常使用。',
      t('map.error.action'),
      directoryHref
    );
  } finally {
    mapNode.dataset.mapLoading = '';
    const loader = document.getElementById('map-loader');
    if (loader && mapNode.dataset.mapReady !== '1') {
      loader.style.opacity = '0';
      window.setTimeout(() => {
        loader.style.display = 'none';
      }, 450);
    }
  }
}

export function setupFacilityMap(): void {
  const mapShell = document.querySelector('.facility-map-container');
  if (!mapShell || mapShell.getAttribute('data-map-observed') === '1') {
    return;
  }

  mapShell.setAttribute('data-map-observed', '1');

  const start = () => {
    void initFacilityMap();
  };

  if (!('IntersectionObserver' in window)) {
    start();
    return;
  }

  activeMapObserver?.disconnect();
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        if (activeMapObserver === observer) activeMapObserver = null;
        start();
      }
    },
    { rootMargin: '250px 0px' }
  );
  activeMapObserver = observer;
  observer.observe(mapShell);
}

export function mountFacilityMap(): void {
  if (typeof document === 'undefined') return;
  const globalMapState = globalThis as {
    __ccusFacilityMapEventsBound?: boolean;
  };
  if (!globalMapState.__ccusFacilityMapEventsBound) {
    document.addEventListener('astro:before-swap', () => {
      activeMapObserver?.disconnect();
      activeMapObserver = null;
      activeMapAbort?.abort();
      activeMapCleanup?.();
      activeMapCleanup = null;
    });
    document.addEventListener('astro:page-load', setupFacilityMap);
    globalMapState.__ccusFacilityMapEventsBound = true;
  }
  setupFacilityMap();
}
