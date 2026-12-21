/**
 * mapStories.ts
 *
 * Declarative, evidence-grounded storymapping definitions for the Facilities
 * Workspace. Every facility ID and policy evidence reference is verified
 * against the exported dataset by scripts/map-stories.test.mjs.
 *
 * Editorial guardrails (docs/PRODUCT_BOUNDARIES.md):
 * - Never draw unverified source-to-sink pipelines.
 * - Strictly separate verified `evidence` policy links from jurisdictional context.
 * - Respect coordinate precision (`exact` / `state` / `country`) via maxZoom caps
 *   and explicit caveats.
 */

export interface BilingualText {
  zh: string;
  en: string;
}

export interface StoryEvidenceRef {
  policyId: string;
  facilityId: string;
}

export interface StoryStepFilter {
  country?: string;
  countries?: string[];
  hub?: string;
  hubs?: string[];
  hubOnly?: boolean;
  evidenceOnly?: boolean;
  exactOnly?: boolean;
  statusGroup?: 'committed';
  ids?: string[];
}

export interface MapStoryStep {
  id: string;
  kicker: BilingualText;
  title: BilingualText;
  summary: BilingualText;
  caveat?: BilingualText;
  /** MapLibre [lng, lat] camera target */
  camera: {
    center: [number, number];
    zoom: number;
    maxZoom: number;
  };
  /** Filter applied to both the MapLibre layer and the synced facility list */
  filter: StoryStepFilter;
  /** Facility IDs spotlighted with glowing rings & labels */
  spotlightIds: string[];
  /** Verified direct policy-to-facility evidence links referenced in this step */
  evidenceRefs?: StoryEvidenceRef[];
  /** Precision tier of the highlighted facilities */
  precisionTier: 'exact' | 'mixed-state' | 'mixed-country';
}

export interface MapStory {
  id: string;
  title: BilingualText;
  shortLabel: BilingualText;
  subtitle: BilingualText;
  steps: MapStoryStep[];
}

export const MAP_STORIES: readonly MapStory[] = [
  {
    id: 'verified-evidence',
    title: {
      zh: '政策落地实证：已核验的政策—项目证据链',
      en: 'Policy-to-Project Evidence Chains',
    },
    shortLabel: {
      zh: '政策实证链',
      en: 'Evidence Chains',
    },
    subtitle: {
      zh: '仅聚焦经人工复核、具备官方来源 URL 的直接项目证据，严格区别于同国地域背景关联。',
      en: 'Focuses strictly on human-verified direct project evidence with official sources, separated from jurisdictional context.',
    },
    steps: [
      {
        id: 'evidence-overview',
        kicker: { zh: '01 / 证据分层', en: '01 / Evidence Tiering' },
        title: {
          zh: '10 条已核验直接证据 vs 4,791 条地域背景匹配',
          en: '10 Verified Direct Evidence Links vs. Jurisdictional Context',
        },
        summary: {
          zh: '数据库收录了 1,110 座设施与 130 项政策，但仅 10 组关联拥有项目级官方资助、合同或入围实证。本导览仅展示可核查的政策落地案例，不以同国位置推断政策适用性。',
          en: 'Across 1,110 facilities and 130 policies, only 10 links currently carry project-specific official grant, contract, or shortlisting evidence. This tour surfaces verified proof without inferring applicability from location alone.',
        },
        caveat: {
          zh: '这 10 座设施包含精确、州/省级及国家级三种坐标精度，缩放级别已按精度封顶。',
          en: 'These 10 records span exact, state-level, and country-level coordinate precision; zoom depth is capped accordingly.',
        },
        camera: { center: [-10, 46], zoom: 2.3, maxZoom: 4.5 },
        filter: { evidenceOnly: true },
        spotlightIds: [
          '201',
          '302',
          '557',
          '560',
          '772',
          '1012',
          '1153',
          '1184',
          '1461',
          '303',
        ],
        precisionTier: 'mixed-country',
      },
      {
        id: 'norway-longship',
        kicker: { zh: '02 / 政府全链兜底', en: '02 / State-Backed Full Chain' },
        title: {
          zh: '挪威 Longship：工业捕集与开放式海上封存协同',
          en: 'Norway Longship: Industrial Capture Meets Open-Access Storage',
        },
        summary: {
          zh: '挪威“长船”计划通过直接公共资助打通难减排源头与共享封存：Brevik 水泥厂捕集项目（201）已投运，Hafslund Oslo Celsio 垃圾焚烧捕集（302）在建，均接入 Northern Lights 共享枢纽（295）。',
          en: 'Norway’s Longship programme bridges hard-to-abate emitters with shared offshore storage: Brevik cement capture (201, operational) and Hafslund Oslo Celsio waste-to-energy (302, under construction) connect into the Northern Lights T&S hub (295).',
        },
        caveat: {
          zh: 'Northern Lights 与 Oslo Celsio 为精确坐标；Brevik（201）在当前快照中标记为州/省级近似精度。',
          en: 'Northern Lights and Oslo Celsio carry exact coordinates; Brevik (201) is marked state-level approximate in the current snapshot.',
        },
        camera: { center: [8.2, 59.9], zoom: 5.6, maxZoom: 7.5 },
        filter: { ids: ['201', '295', '302'] },
        spotlightIds: ['201', '295', '302'],
        evidenceRefs: [
          { policyId: 'norway-longship', facilityId: '201' },
          { policyId: 'norway-longship', facilityId: '302' },
        ],
        precisionTier: 'mixed-state',
      },
      {
        id: 'eu-innovation-fund',
        kicker: { zh: '03 / 欧盟资本赠款', en: '03 / EU Capital Grants' },
        title: {
          zh: '欧盟创新基金：重塑欧洲水泥脱碳与北海封存',
          en: 'EU Innovation Fund: Anchoring European Cement & Offshore Storage',
        },
        summary: {
          zh: '欧盟创新基金（由 EU ETS 配额收入支持）已为多座高门槛项目提供亿元级赠款：法国 VAIA（1461，€1.50亿）、比利时 GO4ZERO（557，€2.30亿）、保加利亚 ANRAV（560，约 €1.90亿）、德国 GeZero（1012）以及挪威 STARFISH 海上封存（772，€2.25亿）。',
          en: 'Backed by EU ETS revenues, the EU Innovation Fund has awarded multi-hundred-million-euro grants to cement and storage pioneers: VAIA France (1461, €150M), GO4ZERO Belgium (557, €230M), ANRAV Bulgaria (560, ~€190M), GeZero Germany (1012), and STARFISH offshore storage (772, €225M).',
        },
        caveat: {
          zh: '仅 VAIA（1461）为精确坐标；GO4ZERO（557）与 ANRAV（560）为国家级质心坐标，地图已限制缩放避免误读厂址。',
          en: 'Only VAIA (1461) has exact coordinates; GO4ZERO (557) and ANRAV (560) are country-level centroids, so zoom is capped.',
        },
        camera: { center: [10.5, 50.8], zoom: 4.1, maxZoom: 5.5 },
        filter: { ids: ['557', '560', '772', '1012', '1461'] },
        spotlightIds: ['557', '560', '772', '1012', '1461'],
        evidenceRefs: [
          { policyId: 'eu-innovation-fund', facilityId: '1461' },
          { policyId: 'eu-innovation-fund', facilityId: '557' },
          { policyId: 'eu-innovation-fund', facilityId: '560' },
          { policyId: 'eu-innovation-fund', facilityId: '1012' },
          { policyId: 'eu-innovation-fund', facilityId: '772' },
        ],
        precisionTier: 'mixed-country',
      },
      {
        id: 'ccfd-and-uk-icc',
        kicker: {
          zh: '04 / 差价合约与集群排序',
          en: '04 / CCfD & Cluster Sequencing',
        },
        title: {
          zh: '丹麦负碳基金与英国工业碳捕集商业模式',
          en: 'Denmark NECCS Contracts & UK Industrial Carbon Capture',
        },
        summary: {
          zh: '除资本赠款外，运营期收入保障成为 FID 关键：丹麦能源署与 BioCirc（1153）签署 2026–2032 年具有约束力的生物质负碳合约；英国 DESNZ 将 HyNet 集群下的 Hanson Padeswood 水泥厂（303）纳入工业碳捕集（ICC）赛道。',
          en: 'Revenue certainty is driving FID across Europe: Denmark signed a binding 2026–2032 NECCS biogenic CO2 contract with BioCirc (1153), while the UK shortlisted Hanson Padeswood Cement Works (303) in HyNet under its Industrial Carbon Capture business model.',
        },
        caveat: {
          zh: '两座设施当前均为州/区域级近似坐标（state precision）。',
          en: 'Both facilities carry state/regional-level approximate coordinates.',
        },
        camera: { center: [3.2, 54.9], zoom: 5.1, maxZoom: 7.0 },
        filter: { ids: ['1153', '303'] },
        spotlightIds: ['1153', '303'],
        evidenceRefs: [
          { policyId: 'denmark-ccfd', facilityId: '1153' },
          {
            policyId: 'uk-industrial-carbon-capture-business-model-2025',
            facilityId: '303',
          },
        ],
        precisionTier: 'mixed-state',
      },
      {
        id: 'canada-itc',
        kicker: {
          zh: '05 / 北美税收抵免',
          en: '05 / North American Tax Credits',
        },
        title: {
          zh: '加拿大 CCUS ITC 与成长基金协同撬动油砂脱碳',
          en: 'Canada CCUS ITC & Growth Fund: Co-Financing Oil Sands CCS',
        },
        summary: {
          zh: '加拿大财政部官方公报明确指出，高达 20 亿加元的 Canada Growth Fund—Strathcona 油砂 CCS 合作项目（1184）得益于联邦 CCUS 投资税收抵免（ITC）方得以推进，体现了税收抵免与碳价差合约的叠加模式。',
          en: 'Canada’s Department of Finance explicitly notes that the up to C$2B Canada Growth Fund–Strathcona oil sands CCS partnership (1184) was made possible by and benefits from the federal CCUS Investment Tax Credit (ITC).',
        },
        caveat: {
          zh: '项目跨阿尔伯塔与萨斯喀彻温两省，地图点位为省级近似坐标。',
          en: 'The partnership spans Alberta and Saskatchewan; the marker reflects a subnational approximate location.',
        },
        camera: { center: [-112.5, 53.6], zoom: 5.2, maxZoom: 6.5 },
        filter: { ids: ['1184'] },
        spotlightIds: ['1184'],
        evidenceRefs: [{ policyId: 'ca-ccus-itc', facilityId: '1184' }],
        precisionTier: 'mixed-state',
      },
    ],
  },
  {
    id: 'hub-clusters',
    title: {
      zh: '从单点到集群：全球共享 CCUS 枢纽格局',
      en: 'From Point Sources to Shared CCUS Hubs',
    },
    shortLabel: {
      zh: '全球 Hub 集群',
      en: 'Shared Hubs',
    },
    subtitle: {
      zh: '570 座设施已归属具名 CCUS 枢纽，观察共享运输与封存（T&S）如何重塑全球部署地理。',
      en: '570 recorded facilities belong to named CCUS hubs—explore how shared transport & storage reshapes deployment geography.',
    },
    steps: [
      {
        id: 'hub-global-shift',
        kicker: { zh: '01 / 基础设施集群化', en: '01 / Hub Economics' },
        title: {
          zh: '半数以上记录项目正依托共享枢纽布局',
          en: 'Over Half of Recorded Facilities Cluster Around Shared Hubs',
        },
        summary: {
          zh: '全库 1,110 座设施中有 570 座归属具名 Hub。通过分摊管网、液化船运与海上封存井的固定资本开支，中小工业排放源得以降低单项目门槛。下方列表已同步切换为全部具名 Hub 成员。',
          en: '570 of 1,110 recorded facilities belong to named hubs. Shared pipelines, shipping terminals, and storage reservoirs let mid-sized emitters avoid building dedicated full-chain infrastructure. The list below is synced to named hub members.',
        },
        caveat: {
          zh: '本平台仅展示共享同一 Hub 标签的成员分布，不构造未经核查的点对点管网连线。',
          en: 'Hub membership is shown by shared hub tagging and highlighting—never by unverified point-to-point pipeline arcs.',
        },
        camera: { center: [-25, 44], zoom: 2.0, maxZoom: 5.0 },
        filter: { hubOnly: true },
        spotlightIds: ['295', '201', '302', '303'],
        precisionTier: 'mixed-country',
      },
      {
        id: 'north-sea-hubs',
        kicker: { zh: '02 / 北海跨境封存', en: '02 / North Sea Storage' },
        title: {
          zh: 'Northern Lights 与 Porthos：欧洲跨境封存主干',
          en: 'Northern Lights & Porthos: Europe’s Cross-Border Spine',
        },
        summary: {
          zh: '挪威 Northern Lights（18 座关联记录）通过液态 CO₂ 船运打通跨国排放源与北海咸水层；荷兰鹿特丹港 Porthos（6 座关联记录）依托港口工业集群与枯竭气田进入实质建设。',
          en: 'Norway’s Northern Lights (18 linked records) unlocks ship-based cross-border storage in the North Sea, while Rotterdam’s Porthos (6 records) anchors port-level industrial capture into depleted offshore gas fields.',
        },
        camera: { center: [5.2, 56.5], zoom: 4.9, maxZoom: 7.0 },
        filter: { hubs: ['Northern Lights', 'Porthos'] },
        spotlightIds: ['295', '201', '302'],
        precisionTier: 'mixed-state',
      },
      {
        id: 'uk-clusters',
        kicker: { zh: '03 / 英国集群排序', en: '03 / UK Cluster Sequencing' },
        title: {
          zh: '英国东西海岸四大集群：NEP、HyNet、Acorn 与 Viking',
          en: 'UK Coastal Clusters: NEP, HyNet, Acorn & Viking',
        },
        summary: {
          zh: '在英国集群排序（Cluster Sequencing）框架下，东海岸 Northern Endurance Partnership（25 座）、西海岸 HyNet（11 座）及苏格兰 Acorn（11 座）、东英格兰 Viking（10 座）形成了欧洲最密集的港口—海域集群带。',
          en: 'Structured around the UK Cluster Sequencing framework, East Coast NEP (25 records), West Coast HyNet (11), Scottish Acorn (11), and Viking CCS (10) form Europe’s densest port-to-offshore CCUS cluster network.',
        },
        camera: { center: [-1.8, 54.6], zoom: 5.4, maxZoom: 7.5 },
        filter: {
          hubs: [
            'Northern Endurance Partnership',
            'Liverpool Bay CO2 storage (Hynet)',
            'Acorn CCS',
            'Viking CCS',
          ],
        },
        spotlightIds: ['303'],
        precisionTier: 'mixed-state',
      },
      {
        id: 'us-midwest-corridor',
        kicker: { zh: '04 / 北美干线管网', en: '04 / US Trunkline Corridor' },
        title: {
          zh: 'Midwest Carbon Express：美国中西部生物乙醇捕集廊道',
          en: 'Midwest Carbon Express: US Bioethanol Capture Corridor',
        },
        summary: {
          zh: 'Midwest Carbon Express 汇聚了 32 座记录节点（多为高纯度发酵尾气生物乙醇厂），依托 45Q 税收抵免的经济性尝试打通跨州干线管网，同时也面临跨州通行权与许可周期的制度检验。',
          en: 'Midwest Carbon Express groups 32 recorded nodes—largely high-purity bioethanol fermentation sources—seeking 45Q economics through a multi-state trunkline while navigating state-level permitting and pore-space rules.',
        },
        caveat: {
          zh: '节点分布反映记录中的 Hub 归属，不代表最终获批管线走向。',
          en: 'Markers indicate recorded hub association and do not represent a final permitted pipeline route.',
        },
        camera: { center: [-96.5, 43.2], zoom: 5.0, maxZoom: 7.0 },
        filter: { hub: 'Midwest carbon express' },
        spotlightIds: [],
        precisionTier: 'mixed-state',
      },
    ],
  },
  {
    id: 'pipeline-delivery',
    title: {
      zh: '公开管线 vs 现实兑现度',
      en: 'Announced Pipeline vs. Delivery Reality',
    },
    shortLabel: {
      zh: '管线与兑现度',
      en: 'Pipeline Reality',
    },
    subtitle: {
      zh: '把首页的“管线—确定性项目”结构结论映射到真实地理空间，直观看见项目成熟度差异。',
      en: 'Maps the gap between 877 announced plans and 152 committed (operational + under-construction) projects across regions.',
    },
    steps: [
      {
        id: 'global-pipeline',
        kicker: { zh: '01 / 全球总览', en: '01 / Full Portfolio' },
        title: {
          zh: '1,110 条全球记录中，近八成仍停留在规划阶段',
          en: 'Nearly Four in Five Recorded Projects Remain Planned',
        },
        summary: {
          zh: '当前全库包含 877 座计划中项目、66 座在建项目、86 座在运项目，以及 81 座已取消/暂停/退役记录。跨类型产能记录不可直接相加为“净封存能力”。',
          en: 'The database tracks 877 planned, 66 under-construction, and 86 operational records alongside 81 cancelled, suspended, or decommissioned entries. Cross-type capacities should not be summed as net storage.',
        },
        camera: { center: [10, 28], zoom: 1.7, maxZoom: 4.5 },
        filter: {},
        spotlightIds: [],
        precisionTier: 'mixed-country',
      },
      {
        id: 'committed-core',
        kicker: { zh: '02 / 确定性核心', en: '02 / Committed Core' },
        title: {
          zh: '剥离规划泡沫：仅看 152 座在运与在建项目',
          en: 'Filtering to Delivery: 152 Operational & Under-Construction Projects',
        },
        summary: {
          zh: '当我们只保留已投运（绿点）与在建（橙点）项目时，全球版图大幅收敛至北美油气/乙醇、中国石化/煤化工试点以及欧洲北海沿岸的港口集群。',
          en: 'Filtering down to operational (emerald) and under-construction (amber) facilities narrows the map to North American gas/ethanol hubs, Chinese industrial pilots, and North Sea port clusters.',
        },
        camera: { center: [10, 32], zoom: 1.85, maxZoom: 5.0 },
        filter: { statusGroup: 'committed' },
        spotlightIds: ['295', '201', '302', '303', '1153'],
        precisionTier: 'mixed-country',
      },
      {
        id: 'north-america-committed',
        kicker: { zh: '03 / 北美落地现实', en: '03 / North America Delivery' },
        title: {
          zh: '北美：全球最大在运基盘与最庞大规划池并存',
          en: 'North America: Largest Operational Base & Deepest Planned Pool',
        },
        summary: {
          zh: '美国（374 条）与加拿大（89 条）合计贡献了全球逾四成项目记录。当前在运和在建确定性项目集中于墨西哥湾沿岸、二叠纪/落基山脉及阿尔伯塔油砂区。',
          en: 'The United States (374) and Canada (89) account for over 40% of global records, with committed operational and construction projects concentrated along the Gulf Coast, Rocky Mountains, and Alberta.',
        },
        camera: { center: [-98, 41], zoom: 3.3, maxZoom: 6.0 },
        filter: {
          countries: ['United States', 'Canada', '美国', '加拿大'],
          statusGroup: 'committed',
        },
        spotlightIds: [],
        precisionTier: 'mixed-state',
      },
      {
        id: 'china-and-asia-committed',
        kicker: { zh: '04 / 中国与亚太实践', en: '04 / China & Asia-Pacific' },
        title: {
          zh: '中国确定性部署：煤化工、炼化与海上封存同步推进',
          en: 'China’s Committed Deployment: Petrochemicals, Coal & Offshore',
        },
        summary: {
          zh: '中国（49 条记录）的在运与在建确定性项目呈现高集中度特征，依托央企能源化工基地（如华东、西北、南海海上）推进捕集—驱油/封存示范。',
          en: 'China’s 49 facility records show a notably high share of operational and under-construction industrial demonstrations anchored around state-owned petrochemical, coal-chemical, and offshore oilfield bases.',
        },
        camera: { center: [108, 34.5], zoom: 3.9, maxZoom: 6.0 },
        filter: {
          countries: ['China', '中国'],
          statusGroup: 'committed',
        },
        spotlightIds: [],
        precisionTier: 'mixed-state',
      },
    ],
  },
];

export function getMapStoryById(
  id: string | null | undefined
): MapStory | null {
  if (!id) return null;
  return MAP_STORIES.find((story) => story.id === id) ?? null;
}

export function getMapStoryStep(
  storyId: string | null | undefined,
  stepIndex: number
): { story: MapStory; step: MapStoryStep; index: number } | null {
  const story = getMapStoryById(storyId);
  if (!story || story.steps.length === 0) return null;
  const clamped = Math.min(
    Math.max(0, Math.floor(Number.isFinite(stepIndex) ? stepIndex : 0)),
    story.steps.length - 1
  );
  return { story, step: story.steps[clamped], index: clamped };
}
