import { MAP_STORIES, getMapStoryStep } from '../data/mapStories.ts';
import { t as translateUi, makePair } from '../i18n/ui.ts';
import type { UiKey } from '../i18n/ui.ts';
import { fetchCachedJson } from '../lib/cachedJsonFetch.ts';
import { renderFacilityCardHtml } from '../lib/facilityCard.mjs';
import {
  computeFacilityStats,
  filterFacilities,
  paginateFacilities,
  sortFacilityItems,
} from '../lib/facilityListQuery.mjs';
import { escapeHtml } from '../lib/html.mjs';
import type { FacilitiesEvidencePayload } from '../pages/api/facilities-evidence.[lang].json.ts';
import {
  WORKSPACE_COMMAND_EVENT,
  WORKSPACE_COORDS_EVENT,
  dispatchWorkspaceCommand,
  getPublishedFacilityCoords,
  publishWorkspaceSnapshot,
  type MobileSurfaceMode,
  type StatusCategoryKey,
  type WorkspaceCommandDetail,
  type WorkspaceViewMode,
} from './facilityWorkspaceBus.ts';

export interface FacilityListItem {
  id: string | number | null;
  name: string | null;
  country: string | null;
  region: string | null;
  sector: string | null;
  type: string | null;
  status: string | null;
  estimatedCapacity: number | null;
  announcedCapacityMax: number | null;
  announcement: string | null;
  hub: string | null;
  partners: string;
  operator: string | null;
  phase: string | null;
  precision: string | null;
}

export interface FacilityFilterState {
  q: string;
  country: string;
  status: string;
  sector: string;
  type: string;
  sort: string;
  page: number;
}

export interface ExtendedWorkspaceState extends FacilityFilterState {
  hub: string;
  hubOnly: boolean;
  evidenceOnly: boolean;
  exactOnly: boolean;
  statusCategories: StatusCategoryKey[] | null;
  bounds: [number, number, number, number] | null;
  view: WorkspaceViewMode;
  mobileSurface: MobileSurfaceMode;
  storyId: string | null;
  storyStep: number;
  selectedFacilityId: string | null;
}

type FacilityQueryFields = Pick<
  FacilityFilterState,
  'q' | 'country' | 'status' | 'sector' | 'type' | 'sort'
> & {
  hub?: string;
  hubOnly?: boolean;
  evidenceOnly?: boolean;
  exactOnly?: boolean;
  view?: WorkspaceViewMode;
  storyId?: string | null;
  storyStep?: number;
  selectedFacilityId?: string | null;
};

const ALL_STATUS_CATEGORIES: readonly StatusCategoryKey[] = [
  'operational',
  'construction',
  'planned',
  'inactive',
];

let abortCurrent: AbortController | null = null;

export function readFacilityFilterState(
  search: string,
  currentPage: number
): FacilityFilterState {
  const params = new URLSearchParams(search);
  const parsedPage = Number(currentPage);
  const page =
    Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.floor(parsedPage) : 1;

  return {
    q: params.get('q') || '',
    country: params.get('country') || '',
    status: params.get('status') || '',
    sector: params.get('sector') || '',
    type: params.get('type') || '',
    sort: params.get('sort') || 'default',
    page,
  };
}

export function readExtendedWorkspaceState(
  search: string,
  currentPage: number
): ExtendedWorkspaceState {
  const base = readFacilityFilterState(search, currentPage);
  const params = new URLSearchParams(search);
  const rawView = params.get('view');
  const view: WorkspaceViewMode =
    rawView === 'split' || rawView === 'list' ? rawView : 'combined';
  const rawStory = params.get('story');
  const resolvedStory = rawStory ? getMapStoryStep(rawStory, 0) : null;
  const rawStep = Number(params.get('step') || '0');
  const storyStep =
    resolvedStory && Number.isFinite(rawStep) && rawStep >= 0
      ? Math.min(Math.floor(rawStep), resolvedStory.story.steps.length - 1)
      : 0;
  const hubParam = params.get('hub') || '';
  const hubOnly = hubParam === '__any__' || params.get('hubs') === '1';

  return {
    ...base,
    hub: hubParam === '__any__' ? '' : hubParam,
    hubOnly,
    evidenceOnly: params.get('evidence') === '1',
    exactOnly: params.get('exact') === '1',
    statusCategories: null,
    bounds: null,
    view,
    mobileSurface: view === 'list' ? 'list' : 'list',
    storyId: resolvedStory ? resolvedStory.story.id : null,
    storyStep,
    selectedFacilityId: params.get('focus') || null,
  };
}

export function hasActiveFacilityQuery(state: FacilityQueryFields): boolean {
  return Boolean(
    state.q ||
    state.country ||
    state.status ||
    state.sector ||
    state.type ||
    state.hub ||
    state.hubOnly ||
    state.evidenceOnly ||
    state.exactOnly ||
    state.storyId ||
    state.sort !== 'default'
  );
}

export function buildFacilityListUrl({
  siteBase,
  listPath,
  state,
  page,
}: {
  siteBase: string;
  listPath: string;
  state: FacilityQueryFields;
  page: number;
}): string {
  const search = new URLSearchParams();
  if (state.q) search.set('q', state.q);
  if (state.country) search.set('country', state.country);
  if (state.status) search.set('status', state.status);
  if (state.sector) search.set('sector', state.sector);
  if (state.type) search.set('type', state.type);
  if (state.hub) search.set('hub', state.hub);
  else if (state.hubOnly) search.set('hubs', '1');
  if (state.evidenceOnly) search.set('evidence', '1');
  if (state.exactOnly) search.set('exact', '1');
  if (state.sort && state.sort !== 'default') search.set('sort', state.sort);
  if (state.view && state.view !== 'combined') search.set('view', state.view);
  if (state.storyId) {
    search.set('story', state.storyId);
    if (state.storyStep && state.storyStep > 0) {
      search.set('step', String(state.storyStep));
    }
  }
  if (state.selectedFacilityId) search.set('focus', state.selectedFacilityId);

  const query = search.toString();
  const cleanBase = siteBase.replace(/\/+$/, '');
  const cleanListPath = listPath.replace(/\/+$/, '');
  const path =
    page <= 1
      ? `${cleanBase}${cleanListPath}/`
      : `${cleanBase}${cleanListPath}/page/${page}/`;
  return `${path}${query ? `?${query}` : ''}`;
}

export function renderFacilityPaginationHtml({
  page,
  total,
  tp,
}: {
  page: number;
  total: number;
  tp: (zh: string, en: string) => string;
}): string {
  if (total <= 1) {
    return '';
  }

  const buttonClass =
    'px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-teal-600 transition-colors text-sm font-medium cursor-pointer';
  const disabledClass =
    'px-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-900 rounded-lg text-slate-300 text-sm cursor-not-allowed';

  const prev = `<button type="button" data-page="${page - 1}" class="${page > 1 ? buttonClass : disabledClass}" ${page > 1 ? '' : 'disabled'}>&larr; ${tp('上一页', 'Previous')}</button>`;
  const next = `<button type="button" data-page="${page + 1}" class="${page < total ? buttonClass : disabledClass}" ${page < total ? '' : 'disabled'}>${tp('下一页', 'Next')} &rarr;</button>`;
  const label = `<span class="text-sm font-bold text-slate-500">${tp(`第 ${page} 页 / 共 ${total} 页`, `Page ${page} of ${total}`)}</span>`;

  return `<nav class="flex justify-center items-center gap-4 mt-10">${prev}${label}${next}</nav>`;
}

async function loadListItems(listUrl: string): Promise<FacilityListItem[]> {
  const parsed = await fetchCachedJson<unknown>(listUrl);
  if (!Array.isArray(parsed)) {
    throw new Error('Facility list payload is not an array.');
  }
  return parsed as FacilityListItem[];
}

export function setupFacilityFiltering(): void {
  const grid = document.getElementById('facility-grid') as HTMLElement | null;
  if (!grid) return;
  if (
    grid.dataset.facilityBound === '1' &&
    abortCurrent &&
    !abortCurrent.signal.aborted
  ) {
    return;
  }

  abortCurrent?.abort();
  const controller = new AbortController();
  abortCurrent = controller;
  const { signal } = controller;
  grid.dataset.facilityBound = '1';

  const workspaceRoot = document.getElementById('facilities-workspace');
  const searchInput = document.getElementById(
    'search-input'
  ) as HTMLInputElement | null;
  const countryFilter = document.getElementById(
    'country-filter'
  ) as HTMLSelectElement | null;
  const statusFilter = document.getElementById(
    'status-filter'
  ) as HTMLSelectElement | null;
  const sectorFilter = document.getElementById(
    'sector-filter'
  ) as HTMLSelectElement | null;
  const typeFilter = document.getElementById(
    'type-filter'
  ) as HTMLSelectElement | null;
  const sortSelect = document.getElementById(
    'sort-select'
  ) as HTMLSelectElement | null;
  const noResults = document.getElementById('no-results');
  const paginationHost = document.getElementById('facility-pagination');
  const activeChipsHost = document.getElementById('active-filter-chips');
  const storyBannerHost = document.getElementById('story-list-sync-banner');

  const statCount = document.getElementById('stat-count');
  const statCapacity = document.getElementById('stat-capacity');
  const statOperational = document.getElementById('stat-operational');
  const statOperationalCap = document.getElementById('stat-operational-cap');
  const statConstructionCap = document.getElementById('stat-construction-cap');

  const chipEvidence = document.getElementById(
    'chip-evidence-only'
  ) as HTMLButtonElement | null;
  const chipHubs = document.getElementById(
    'chip-hubs-only'
  ) as HTMLButtonElement | null;
  const chipExact = document.getElementById(
    'chip-exact-only'
  ) as HTMLButtonElement | null;
  const resetBtn = document.getElementById(
    'reset-filters-btn'
  ) as HTMLButtonElement | null;
  const storyLaunchBtn = document.getElementById(
    'launch-story-btn'
  ) as HTMLButtonElement | null;

  const pageSize = Number(grid.dataset.pageSize) || 48;
  const siteBase = grid.dataset.siteBase || '';
  const listPath = grid.dataset.listPath || '/facilities';
  const lang = grid.dataset.lang === 'en' ? 'en' : 'zh';
  const isEn = lang === 'en';
  const listUrl =
    grid.dataset.listUrl || `${siteBase}/api/facilities-list.${lang}.json`;
  const evidenceUrl =
    grid.dataset.evidenceUrl ||
    `${siteBase}/api/facilities-evidence.${lang}.json`;
  const t = (key: UiKey) => translateUi(lang, key);
  const tp = makePair(lang);
  const cardCtx = { base: siteBase, lang, t, tp };

  const state = readExtendedWorkspaceState(
    window.location.search,
    Number(grid.dataset.currentPage) || 1
  );

  // Snapshot saved before entering Story mode so exiting restores user's prior filters
  let preStorySnapshot: Pick<
    ExtendedWorkspaceState,
    | 'q'
    | 'country'
    | 'status'
    | 'sector'
    | 'type'
    | 'hub'
    | 'hubOnly'
    | 'evidenceOnly'
    | 'exactOnly'
    | 'statusCategories'
    | 'bounds'
  > | null = null;

  let cachedItems: FacilityListItem[] | null = null;
  let lastSnapshot: Parameters<typeof publishWorkspaceSnapshot>[0] | null =
    null;
  let evidenceIdSet = new Set<string>();
  let lastRenderedGridSignature = '';
  let searchDebounceTimer: number | null = null;
  let searchCameraTimer: number | null = null;
  let latestRequestId = 0;

  const ensureEvidenceIds = async (): Promise<Set<string>> => {
    if (evidenceIdSet.size > 0) return evidenceIdSet;
    try {
      const payload =
        await fetchCachedJson<FacilitiesEvidencePayload>(evidenceUrl);
      evidenceIdSet = new Set(Object.keys(payload?.verifiedByFacility ?? {}));
    } catch {
      // keep empty fallback
    }
    return evidenceIdSet;
  };

  const applyViewToDom = () => {
    if (workspaceRoot) {
      workspaceRoot.dataset.view = state.view;
      workspaceRoot.dataset.mobileSurface = state.mobileSurface;
      workspaceRoot.dataset.storyActive = state.storyId ? '1' : '0';
    }
    document
      .querySelectorAll<HTMLButtonElement>('[data-view-mode]')
      .forEach((btn) => {
        const active = btn.dataset.viewMode === state.view;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      });
    document
      .querySelectorAll<HTMLButtonElement>('[data-mobile-surface]')
      .forEach((btn) => {
        const active = btn.dataset.mobileSurface === state.mobileSurface;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      });
    if (storyLaunchBtn) {
      storyLaunchBtn.setAttribute(
        'aria-pressed',
        state.storyId ? 'true' : 'false'
      );
      storyLaunchBtn.classList.toggle('is-active', Boolean(state.storyId));
    }
  };

  const applyStateToControls = () => {
    if (searchInput && searchInput.value !== state.q) {
      searchInput.value = state.q;
    }
    if (countryFilter) countryFilter.value = state.country;
    if (statusFilter) statusFilter.value = state.status;
    if (sectorFilter) sectorFilter.value = state.sector;
    if (typeFilter) typeFilter.value = state.type;
    if (sortSelect) sortSelect.value = state.sort;

    const toggleChip = (btn: HTMLButtonElement | null, on: boolean) => {
      if (!btn) return;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.classList.toggle('is-active', on);
    };
    toggleChip(chipEvidence, state.evidenceOnly);
    toggleChip(chipHubs, state.hubOnly);
    toggleChip(chipExact, state.exactOnly);

    const anyActive =
      hasActiveFacilityQuery(state) ||
      Boolean(state.bounds) ||
      Boolean(state.statusCategories);
    if (resetBtn) {
      resetBtn.classList.toggle('hidden', !anyActive);
    }

    if (activeChipsHost) {
      const dynamicChips: string[] = [];
      if (state.hub) {
        dynamicChips.push(
          `<span class="fm-active-chip"><span>${escapeHtml(tp('集群', 'Hub'))}: ${escapeHtml(state.hub)}</span><button type="button" data-clear-chip="hub" aria-label="${escapeHtml(tp('清除集群筛选', 'Clear hub filter'))}">&times;</button></span>`
        );
      }
      if (state.bounds) {
        dynamicChips.push(
          `<span class="fm-active-chip"><span>${escapeHtml(tp('当前地图视野内', 'Within map view'))}</span><button type="button" data-clear-chip="bounds" aria-label="${escapeHtml(tp('清除地图视野筛选', 'Clear map view filter'))}">&times;</button></span>`
        );
      }
      if (state.statusCategories) {
        dynamicChips.push(
          `<span class="fm-active-chip"><span>${escapeHtml(tp('已按图例筛选状态', 'Legend status filter'))} (${state.statusCategories.length})</span><button type="button" data-clear-chip="statusCategories" aria-label="${escapeHtml(tp('清除图例筛选', 'Clear legend filter'))}">&times;</button></span>`
        );
      }
      activeChipsHost.innerHTML = dynamicChips.join('');
      activeChipsHost.classList.toggle('hidden', dynamicChips.length === 0);
    }

    if (storyBannerHost) {
      const resolved = state.storyId
        ? getMapStoryStep(state.storyId, state.storyStep)
        : null;
      if (resolved) {
        const title = isEn ? resolved.step.title.en : resolved.step.title.zh;
        storyBannerHost.innerHTML = `<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/80 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-800/70 dark:bg-teal-950/40 dark:text-teal-200">
          <span><strong>${escapeHtml(tp('导览联动列表：', 'Story-synced list: '))}</strong>${escapeHtml(title)}</span>
          <button type="button" data-banner-exit-story class="font-bold underline decoration-teal-500/70 underline-offset-2 hover:text-teal-700 dark:hover:text-white cursor-pointer">${escapeHtml(tp('退出导览并查看全部', 'Exit story & show all'))}</button>
        </div>`;
        storyBannerHost.classList.remove('hidden');
      } else {
        storyBannerHost.innerHTML = '';
        storyBannerHost.classList.add('hidden');
      }
    }

    applyViewToDom();
  };

  const syncUrl = (page: number) => {
    const url = buildFacilityListUrl({ siteBase, listPath, state, page });
    window.history.replaceState(window.history.state, '', url);
  };

  const renderPagination = (
    page: number,
    total: number,
    allItems: FacilityListItem[]
  ) => {
    if (!paginationHost) return;
    const html = renderFacilityPaginationHtml({ page, total, tp });
    paginationHost.innerHTML = html;
    if (!html) return;

    paginationHost
      .querySelectorAll<HTMLButtonElement>('button[data-page]')
      .forEach((button) => {
        button.addEventListener(
          'click',
          () => {
            const target = Number(button.dataset.page);
            if (!Number.isFinite(target) || target < 1 || target > total) {
              return;
            }
            state.page = target;
            render(allItems, 'none');
            grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
          },
          { signal }
        );
      });
  };

  const computeEffectiveFilter = () => {
    const coordsById = getPublishedFacilityCoords();
    if (state.storyId) {
      const resolved = getMapStoryStep(state.storyId, state.storyStep);
      if (resolved) {
        const sf = resolved.step.filter;
        return {
          country: sf.country || '',
          countries: sf.countries,
          hub: sf.hub || '',
          hubs: sf.hubs,
          hubOnly: Boolean(sf.hubOnly),
          evidenceOnly: Boolean(sf.evidenceOnly),
          evidenceFacilityIds: evidenceIdSet,
          exactOnly: Boolean(sf.exactOnly),
          statusGroup: sf.statusGroup,
          ids: sf.ids,
          statusCategories: state.statusCategories,
          coordsById,
        };
      }
    }

    return {
      q: state.q,
      country: state.country,
      status: state.status,
      sector: state.sector,
      type: state.type,
      hub: state.hub,
      hubOnly: state.hubOnly,
      evidenceOnly: state.evidenceOnly,
      evidenceFacilityIds: evidenceIdSet,
      exactOnly: state.exactOnly,
      statusCategories: state.statusCategories,
      bounds: state.bounds,
      coordsById,
    };
  };

  const render = (
    allItems: FacilityListItem[],
    cameraIntent: 'none' | 'fit' | 'story' | 'focus' = 'none'
  ) => {
    const effectiveFilter = computeEffectiveFilter();
    const filtered = filterFacilities(allItems, effectiveFilter);
    const sorted = sortFacilityItems(filtered, state.sort);
    const paged = paginateFacilities(sorted, state.page, pageSize);
    state.page = paged.page;

    // Diff signature before rewriting DOM so clicks on rendered cards are never dropped
    const nextSignature = `${paged.page}|${paged.items.map((x: FacilityListItem) => x.id).join(',')}|${evidenceIdSet.size}`;
    if (nextSignature !== lastRenderedGridSignature) {
      grid.innerHTML = paged.items
        .map(
          (item: FacilityListItem) =>
            `<div class="facility-item">${renderFacilityCardHtml(item, {
              ...cardCtx,
              hasVerifiedEvidence: evidenceIdSet.has(String(item.id ?? '')),
            })}</div>`
        )
        .join('');
      lastRenderedGridSignature = nextSignature;
    }

    const stats = computeFacilityStats(filtered);
    if (statCount) statCount.textContent = stats.count.toString();
    if (statCapacity) statCapacity.textContent = stats.capacity.toFixed(1);
    if (statOperational)
      statOperational.textContent = stats.operational.toString();
    if (statOperationalCap)
      statOperationalCap.textContent = stats.operationalCap.toFixed(1);
    if (statConstructionCap)
      statConstructionCap.textContent = stats.constructionCap.toFixed(1);

    if (noResults)
      noResults.style.display = stats.count === 0 ? 'block' : 'none';

    applyStateToControls();
    renderPagination(paged.page, paged.total, allItems);
    syncUrl(paged.page);

    const isFiltered =
      Boolean(state.storyId) ||
      hasActiveFacilityQuery(state) ||
      Boolean(state.bounds) ||
      Boolean(state.statusCategories);

    const snapshot = {
      q: state.q,
      country: state.country,
      status: state.status,
      sector: state.sector,
      type: state.type,
      hub: state.hub,
      hubOnly: state.hubOnly,
      evidenceOnly: state.evidenceOnly,
      exactOnly: state.exactOnly,
      statusCategories: state.statusCategories,
      bounds: state.bounds,
      sort: state.sort,
      view: state.view,
      mobileSurface: state.mobileSurface,
      storyId: state.storyId,
      storyStep: state.storyStep,
      selectedFacilityId: state.selectedFacilityId,
      matchedIds: filtered.map((item: FacilityListItem) =>
        String(item.id ?? '')
      ),
      matchedCount: filtered.length,
      isFiltered,
      cameraIntent,
    };
    lastSnapshot = snapshot;
    publishWorkspaceSnapshot(snapshot);
  };

  const triggerLoadAndRender = async (
    cameraIntent: 'none' | 'fit' | 'story' | 'focus' = 'none'
  ) => {
    const requestId = ++latestRequestId;
    try {
      const [items] = await Promise.all([
        cachedItems ? Promise.resolve(cachedItems) : loadListItems(listUrl),
        ensureEvidenceIds(),
      ]);
      cachedItems = items;
      if (signal.aborted || requestId !== latestRequestId) return;
      render(items, cameraIntent);
    } catch (error) {
      if (!signal.aborted) {
        console.warn(
          'Facility list payload could not be loaded; keeping SSR cards.',
          error
        );
      }
    }
  };

  const prefetchList = () => {
    if (signal.aborted) return;
    Promise.all([loadListItems(listUrl), ensureEvidenceIds()])
      .then(([items]) => {
        cachedItems = items;
      })
      .catch((error) => {
        if (!signal.aborted) {
          console.warn('Facility list prefetch failed.', error);
        }
      });
  };

  const exitStoryIfActive = () => {
    if (!state.storyId) return;
    state.storyId = null;
    state.storyStep = 0;
    preStorySnapshot = null;
  };

  const onSelectFilterChange = () => {
    const nextCountry = countryFilter?.value ?? '';
    const nextStatus = statusFilter?.value ?? '';
    const nextSector = sectorFilter?.value ?? '';
    const nextType = typeFilter?.value ?? '';
    const nextSort = sortSelect?.value || 'default';

    if (
      nextCountry === state.country &&
      nextStatus === state.status &&
      nextSector === state.sector &&
      nextType === state.type &&
      nextSort === state.sort
    ) {
      return;
    }

    const sortOnly =
      nextCountry === state.country &&
      nextStatus === state.status &&
      nextSector === state.sector &&
      nextType === state.type &&
      nextSort !== state.sort;

    if (!sortOnly) {
      exitStoryIfActive();
    }

    state.country = nextCountry;
    state.status = nextStatus;
    state.sector = nextSector;
    state.type = nextType;
    state.sort = nextSort;
    state.page = 1;
    void triggerLoadAndRender(sortOnly ? 'none' : 'fit');
  };

  const onSearchInput = () => {
    const nextQ = searchInput?.value ?? '';
    if (nextQ === state.q) return;
    exitStoryIfActive();
    state.q = nextQ;
    state.page = 1;

    if (searchDebounceTimer !== null) window.clearTimeout(searchDebounceTimer);
    if (searchCameraTimer !== null) window.clearTimeout(searchCameraTimer);

    searchDebounceTimer = window.setTimeout(() => {
      void triggerLoadAndRender('none');
    }, 110);

    // Gentle camera settle only after user pauses typing (no DOM / URL mutation)
    searchCameraTimer = window.setTimeout(() => {
      if (
        !signal.aborted &&
        document.body.contains(grid) &&
        state.q.trim().length >= 2 &&
        lastSnapshot
      ) {
        publishWorkspaceSnapshot({
          ...lastSnapshot,
          cameraIntent: 'fit',
        });
      }
    }, 450);
  };

  const resetAllFilters = () => {
    state.q = '';
    state.country = '';
    state.status = '';
    state.sector = '';
    state.type = '';
    state.hub = '';
    state.hubOnly = false;
    state.evidenceOnly = false;
    state.exactOnly = false;
    state.statusCategories = null;
    state.bounds = null;
    state.sort = 'default';
    state.storyId = null;
    state.storyStep = 0;
    state.selectedFacilityId = null;
    state.page = 1;
    preStorySnapshot = null;
    void triggerLoadAndRender('fit');
  };

  // Bind control events
  applyStateToControls();

  const selectControls = [
    countryFilter,
    statusFilter,
    sectorFilter,
    typeFilter,
    sortSelect,
  ].filter((el): el is HTMLSelectElement => Boolean(el));

  if (searchInput) {
    searchInput.addEventListener('input', onSearchInput, { signal });
    searchInput.addEventListener('focusin', prefetchList, {
      once: true,
      signal,
    });
    searchInput.addEventListener('pointerdown', prefetchList, {
      once: true,
      signal,
    });
  }

  selectControls.forEach((el) => {
    el.addEventListener('change', onSelectFilterChange, { signal });
    el.addEventListener('focusin', prefetchList, { once: true, signal });
    el.addEventListener('pointerdown', prefetchList, { once: true, signal });
  });

  chipEvidence?.addEventListener(
    'click',
    () => {
      exitStoryIfActive();
      state.evidenceOnly = !state.evidenceOnly;
      state.page = 1;
      void triggerLoadAndRender('fit');
    },
    { signal }
  );

  chipHubs?.addEventListener(
    'click',
    () => {
      exitStoryIfActive();
      state.hubOnly = !state.hubOnly;
      if (!state.hubOnly) state.hub = '';
      state.page = 1;
      void triggerLoadAndRender('fit');
    },
    { signal }
  );

  chipExact?.addEventListener(
    'click',
    () => {
      exitStoryIfActive();
      state.exactOnly = !state.exactOnly;
      state.page = 1;
      void triggerLoadAndRender('none');
    },
    { signal }
  );

  resetBtn?.addEventListener('click', resetAllFilters, { signal });

  storyLaunchBtn?.addEventListener(
    'click',
    () => {
      if (state.storyId) {
        dispatchWorkspaceCommand({ type: 'exit-story' });
      } else {
        dispatchWorkspaceCommand({
          type: 'start-story',
          payload: { storyId: MAP_STORIES[0].id, step: 0 },
        });
      }
    },
    { signal }
  );

  document
    .querySelectorAll<HTMLButtonElement>('[data-view-mode]')
    .forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const mode = btn.dataset.viewMode as WorkspaceViewMode | undefined;
          if (!mode || mode === state.view) return;
          state.view = mode;
          if (mode === 'list' && state.storyId) {
            state.storyId = null;
            state.storyStep = 0;
          }
          applyViewToDom();
          syncUrl(state.page);
          window.dispatchEvent(new Event('resize'));
        },
        { signal }
      );
    });

  document
    .querySelectorAll<HTMLButtonElement>('[data-mobile-surface]')
    .forEach((btn) => {
      btn.addEventListener(
        'click',
        () => {
          const surface = btn.dataset.mobileSurface as
            | MobileSurfaceMode
            | undefined;
          if (!surface) return;
          state.mobileSurface = surface;
          applyViewToDom();
          window.dispatchEvent(new Event('resize'));
          if (surface === 'map' && window.innerWidth < 768) {
            document
              .querySelector('.fm-map-pane')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        },
        { signal }
      );
    });

  activeChipsHost?.addEventListener(
    'click',
    (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-clear-chip]'
      );
      if (!btn) return;
      const key = btn.dataset.clearChip;
      if (key === 'hub') state.hub = '';
      if (key === 'bounds') state.bounds = null;
      if (key === 'statusCategories') state.statusCategories = null;
      state.page = 1;
      void triggerLoadAndRender('fit');
    },
    { signal }
  );

  storyBannerHost?.addEventListener(
    'click',
    (ev) => {
      if (
        (ev.target as HTMLElement | null)?.closest('[data-banner-exit-story]')
      ) {
        dispatchWorkspaceCommand({ type: 'exit-story' });
      }
    },
    { signal }
  );

  // List card interactions: locate button & hover sync (never intercepts detail anchor clicks!)
  grid.addEventListener(
    'click',
    (ev) => {
      const locateBtn = (ev.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-locate-facility]'
      );
      if (!locateBtn) return;
      ev.preventDefault();
      const facilityId = locateBtn.dataset.locateFacility || '';
      if (!facilityId) return;
      if (state.view === 'list') {
        state.view = 'combined';
      }
      state.mobileSurface = 'map';
      state.selectedFacilityId = facilityId;
      applyViewToDom();
      void triggerLoadAndRender('focus');
      dispatchWorkspaceCommand({
        type: 'locate-facility',
        payload: { facilityId },
      });
    },
    { signal }
  );

  grid.addEventListener(
    'pointerover',
    (ev) => {
      if (state.view !== 'split') return;
      const card = (ev.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-facility-id]'
      );
      const fid = card?.dataset.facilityId || null;
      dispatchWorkspaceCommand({
        type: 'hover-facility',
        payload: { facilityId: fid },
      });
    },
    { signal }
  );

  grid.addEventListener(
    'pointerleave',
    () => {
      if (state.view !== 'split') return;
      dispatchWorkspaceCommand({
        type: 'hover-facility',
        payload: { facilityId: null },
      });
    },
    { signal }
  );

  // Handle commands dispatched from the MapLibre component
  const handleCommand = (ev: Event) => {
    const detail = (ev as CustomEvent<WorkspaceCommandDetail>).detail;
    switch (detail.type) {
      case 'toggle-status-category': {
        const cat = detail.payload?.category as StatusCategoryKey | undefined;
        if (!cat) return;
        const current = new Set<StatusCategoryKey>(
          state.statusCategories ?? ALL_STATUS_CATEGORIES
        );
        if (current.has(cat)) {
          current.delete(cat);
        } else {
          current.add(cat);
        }
        state.statusCategories =
          current.size === ALL_STATUS_CATEGORIES.length
            ? null
            : Array.from(current);
        state.page = 1;
        void triggerLoadAndRender('none');
        break;
      }
      case 'focus-hub': {
        const hub = String(detail.payload?.hub ?? '').trim();
        if (!hub) return;
        exitStoryIfActive();
        state.hub = hub;
        state.hubOnly = false;
        state.bounds = null;
        state.page = 1;
        void triggerLoadAndRender('fit');
        break;
      }
      case 'apply-bounds': {
        const bounds = detail.payload?.bounds as
          | [number, number, number, number]
          | undefined;
        if (!Array.isArray(bounds) || bounds.length !== 4) return;
        exitStoryIfActive();
        state.bounds = bounds;
        state.page = 1;
        void triggerLoadAndRender('none');
        break;
      }
      case 'clear-bounds': {
        state.bounds = null;
        state.page = 1;
        void triggerLoadAndRender('none');
        break;
      }
      case 'select-facility': {
        const fid = detail.payload?.facilityId
          ? String(detail.payload.facilityId)
          : null;
        state.selectedFacilityId = fid;
        void triggerLoadAndRender(fid ? 'focus' : 'none');
        break;
      }
      case 'start-story': {
        const storyId = String(detail.payload?.storyId || MAP_STORIES[0].id);
        const step = Number(detail.payload?.step ?? 0);
        if (!state.storyId) {
          preStorySnapshot = {
            q: state.q,
            country: state.country,
            status: state.status,
            sector: state.sector,
            type: state.type,
            hub: state.hub,
            hubOnly: state.hubOnly,
            evidenceOnly: state.evidenceOnly,
            exactOnly: state.exactOnly,
            statusCategories: state.statusCategories,
            bounds: state.bounds,
          };
        }
        if (state.view === 'list') state.view = 'combined';
        state.mobileSurface = 'map';
        state.storyId = storyId;
        state.storyStep = Number.isFinite(step) ? step : 0;
        state.selectedFacilityId = null;
        state.page = 1;
        void triggerLoadAndRender('story');
        if (window.innerWidth < 768) {
          requestAnimationFrame(() => {
            document
              .querySelector('.fm-map-pane')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        }
        break;
      }
      case 'set-story-step': {
        if (!state.storyId) return;
        const step = Number(detail.payload?.step ?? 0);
        const resolved = getMapStoryStep(state.storyId, step);
        if (!resolved) return;
        state.storyStep = resolved.index;
        state.page = 1;
        void triggerLoadAndRender('story');
        break;
      }
      case 'exit-story': {
        state.storyId = null;
        state.storyStep = 0;
        if (preStorySnapshot) {
          Object.assign(state, preStorySnapshot);
          preStorySnapshot = null;
        }
        state.page = 1;
        void triggerLoadAndRender('fit');
        break;
      }
      case 'reset-all': {
        resetAllFilters();
        break;
      }
      case 'scroll-to-list': {
        state.mobileSurface = 'list';
        applyViewToDom();
        grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }
      default:
        break;
    }
  };
  window.addEventListener(WORKSPACE_COMMAND_EVENT, handleCommand, { signal });

  // When map publishes coordinates, re-apply bounds filter if active
  window.addEventListener(
    WORKSPACE_COORDS_EVENT,
    () => {
      if (state.bounds && cachedItems) {
        render(cachedItems, 'none');
      }
    },
    { signal }
  );

  // Initial load & sync with MapLibre
  const initialCameraIntent = state.storyId
    ? 'story'
    : state.selectedFacilityId
      ? 'focus'
      : hasActiveFacilityQuery(state)
        ? 'fit'
        : 'none';

  if (
    hasActiveFacilityQuery(state) ||
    state.selectedFacilityId ||
    state.storyId
  ) {
    void triggerLoadAndRender(initialCameraIntent);
  } else if ('requestIdleCallback' in window) {
    const idleId = window.requestIdleCallback(
      () => void triggerLoadAndRender('none'),
      { timeout: 1200 }
    );
    signal.addEventListener('abort', () => window.cancelIdleCallback(idleId), {
      once: true,
    });
  } else {
    const timerId = globalThis.setTimeout(
      () => void triggerLoadAndRender('none'),
      350
    );
    signal.addEventListener('abort', () => globalThis.clearTimeout(timerId), {
      once: true,
    });
  }

  signal.addEventListener(
    'abort',
    () => {
      if (searchDebounceTimer !== null)
        window.clearTimeout(searchDebounceTimer);
      if (searchCameraTimer !== null) window.clearTimeout(searchCameraTimer);
    },
    { once: true }
  );
}

export function mountFacilitiesIndex(): void {
  if (typeof document === 'undefined') return;
  const globalListState = globalThis as {
    __ccusFacilitiesIndexEventsBound?: boolean;
  };
  if (!globalListState.__ccusFacilitiesIndexEventsBound) {
    document.addEventListener('astro:before-swap', () => {
      abortCurrent?.abort();
      abortCurrent = null;
    });
    document.addEventListener('astro:page-load', setupFacilityFiltering);
    globalListState.__ccusFacilitiesIndexEventsBound = true;
  }
  setupFacilityFiltering();
}
