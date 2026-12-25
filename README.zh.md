<div align="center">

<img src="https://raw.githubusercontent.com/liuh886/ccus-policy-hub/main/public/logo_optimized.svg" width="120" height="120" alt="CCUS Policy Hub Logo" />

# CCUS Policy Hub｜全球 CCUS 政策与设施数据库

### 面向碳捕集、利用与封存的可验证上下文基础设施（Context Infrastructure）

[![Deploy Status](https://github.com/liuh886/ccus-policy-hub/actions/workflows/deploy.yml/badge.svg)](https://github.com/liuh886/ccus-policy-hub/actions)
[![Built with Astro](https://img.shields.io/badge/Built%20with-Astro-ff5a03.svg)](https://astro.build)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.21110615.svg)](https://doi.org/10.5281/zenodo.21110615)

[**English**](./README.md) | [**简体中文**]

[在线站点](https://liuh886.github.io/ccus-policy-hub/) · [数据清单](https://liuh886.github.io/ccus-policy-hub/data/manifest.json) · [质量与新鲜度](https://liuh886.github.io/ccus-policy-hub/data/quality.json) · [产品边界](docs/PRODUCT_BOUNDARIES.md) · [路线图](docs/ROADMAP.md) · [DOI](https://doi.org/10.5281/zenodo.21110615)

</div>

---

> **面向 CCUS 的上下文基础设施（Context Infrastructure）：** CCUS Policy Hub 交付可验证、中英双语、人机共读的上下文层——立足官方来源与静态数据契约，将推理、工作流编排与最终决策留给研究者与外部 Agent。阶段边界与法律适用范围见[产品边界](docs/PRODUCT_BOUNDARIES.md)，当前里程碑见[路线图](docs/ROADMAP.md)。

---

## 为什么是 Context Infrastructure？

AI Agent 与研究者在处理 CCUS 问题时，很少因为“找不到网页”而失败，更常因为政策规则、设施记录、关系声明与数据新鲜度彼此割裂、缺乏类型约束且无法核验而出错。CCUS Policy Hub 将经过治理的上下文视作可审计的静态工程产物，围绕四项工程承诺构建：

- **可溯源（Grounded）：** 权威数据统一源于 SQLite 单一事实来源（`agent/ccus-ai-agent/db/ccus_master.sqlite`），并尽可能绑定官方来源、冻结证据快照、SHA-256 哈希及 UTF-16 引文偏移量。
- **强类型（Typed）：** 政策、设施、国家、上下文包、证据包、项目护照与设施—政策关联均附带版本化 JSON Schema，并通过显式 `link_type` 与可空 `relation_subtype` 严格区分直接证据与地理背景。
- **时间与不确定性显式建模（Explicit time & uncertainty）：** 将按实体类型拆分的历史核验分布、Focus Set 与 Baseline Archive 分层维护、五类显式缺失值、草稿隔离以及现行性标记作为一等结构化字段公开输出，把时间范围与认知边界纳入工程契约。
- **可验证（Verifiable）：** 提供无需启动站点的独立消费端 CLI，在本地静态目录与 GitHub Pages 部署后均可验证 manifest、Schema、哈希、锚点与发布指纹。

```mermaid
flowchart LR
    A["官方来源\n(法规、监管机构、IEA 与项目方)"] --> B[("SQLite SSOT\nccus_master.sqlite")]
    B --> C["确定性投影\n(审计、双语一致性、JSON Schema、SHA-256)"]
    C --> D["Astro 站点\n(双语研究前端 + Pagefind)"]
    C --> E["静态 Agent 接口\n(manifest、summary、context、evidence、passports)"]
```

- **单一事实来源（SSOT）：** `agent/ccus-ai-agent/db/ccus_master.sqlite`。
- **发布内容层：** `src/content/policies/{en,zh}` 与 `src/content/facilities/{en,zh}`。
- **公共数据层：** `public/data/*.json`、`public/data/schemas/`、`public/data/discovery/catalog.schema.json`，以及构建期生成的 `dist/data/release.json`。
- **前端技术栈：** Astro 5、Tailwind CSS 4、Chart.js、**MapLibre GL JS** 与 Pagefind，通过 GitHub Pages 静态发布。

---

## 实时数据快照与分层维护

以下数量与日期均核对自当前仓库的 [`public/data/quality.json`](public/data/quality.json)、[`public/data/dataset-versions.json`](public/data/dataset-versions.json) 与 [`public/data/manifest.json`](public/data/manifest.json)。下游应用请动态读取对应接口，不要硬编码文档数字。

### 已发布核心语料

| 数据集              | 数量 / 状态                                            | 核验日期分布（`dataset-versions.json` / `quality.json`） |
| ------------------- | ------------------------------------------------------ | -------------------------------------------------------- |
| 政策记录            | **130** 项（`124` 已审查，`6` 草稿）                   | `2026-02-07` 至 `2026-10-28`                             |
| 设施记录            | **1,110** 条（`248` 条缺少估算能力）                   | `2026-03-28` 至 `2026-04-03`                             |
| 国家治理档案        | **65** 个                                              | `2026-03-19` 至 `2026-09-09`                             |
| 类型化设施—政策关联 | **4,801** 条（其中已核验直接 `evidence` **10** 条）    | 详见下方关系分布表                                       |
| 设施新闻记录        | **6,826** 条，覆盖 `1,045` 座设施（`5,298` 条有标题）  | 基线归档                                                 |
| 元数据最近检查日期  | `2026-12-21`                                           | `data_as_of` = `2026-10-28`（单条记录最大审计日期）      |
| 来源 URL 缺口状态   | **0** 个 P0 URL 缺口（`130/130` 有 URL，`0` 缺失来源） | 见[政策原文就绪度报告](docs/policy-source-readiness.md)  |

> `data_as_of` 记录各表 `provenance_last_audit_date` 的单条最大值，各实体类型的实际核验日期范围见上表。设施记录对应价值链中的单一跟踪条目（捕集、运输、封存或全链条），同一大型项目可能拆分为多条记录。

### Context Infrastructure 产物

| 产物                                  |        数量 | 说明                                                                                                                                                             |
| ------------------------------------- | ----------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 精简摘要切片 `summary/`               |       **3** | `facilities-distribution.json`（`1,110`）、`policies-index.json`（`130`）、`countries-brief.json`（`65`）                                                        |
| 双语上下文包 `context/`               |      **20** | `9` 项政策 + `1` 个政策族（`us-section-45q`）× `en`/`zh`；`evidence_level: record_summary`                                                                       |
| 已核验证据包 / 锚点 `evidence/`       | **12 / 14** | `11` 个 `git_inline` + `1` 个 `external_archive`（`us-obbba-45q-2025`）；`14` 个锚点均经人工核验（`coverage: historical_snapshot`，`currentness: not_verified`） |
| 来源发现目录 `discovery/catalog.json` |      **14** | `12` 条 `public_frozen_text`（`verified`）+ `2` 条 `private_original_metadata`（`draft`：`gccsi-ccus-progress-china-en`、`uk-energy-act-2023-enacted`）          |
| Wave 1 项目护照（Project Passports）  |       **3** | `6` 个中英双语文件（`295`、`302`、`458`）· `draft`（待签核）                                                                                                     |
| 已复核中文分析译文                    |     **299** | 绑定英文原句证据的译文，覆盖 `299/649` 个分析维度（其余 `350` 个为英文回退）                                                                                     |

> 原文就绪度分诊（[政策原文就绪度报告](docs/policy-source-readiness.md)）：**`0` 个 P0 URL 缺口**（`98` P1、`32` P2；相对 `2026-10-30` 采集清单，`66` 项政策标记为 `ARCHIVE_URL_CHANGED_SINCE_CAPTURE`；快照 `currentness: not_verified`）。

### 分层维护机制（Tiered Curation）

分层维护将高频复核聚焦于 **20 项核心政策**与 **7 座旗舰项目**，同时保留全库记录作为可持续访问的基线归档（[`scripts/data/focus-set.json`](scripts/data/focus-set.json)）：

| 层级                 | 政策                                                                                                                      | 设施                                                                                                                                    | 复核周期                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| **Focus Set**        | **20** 项（`20/20` 有核验日期，`18/20` 中文齐全；核验范围 `2026-02-07`–`2026-10-28`；到期范围 `2026-05-08`–`2027-01-26`） | **7** 座旗舰设施（`4/7` 有直接证据关联；核验于 `2026-03-28`；到期 `2026-09-24`）+ **1** 个预留 `AIDC + CCS` 槽位（`pending_ingestion`） | 政策：**90 天** · 设施：**180 天** |
| **Baseline Archive** | **110** 项                                                                                                                | **1,103** 座                                                                                                                            | 按需更新                           |

---

## 作为 Context Infrastructure 消费

外部 AI Agent、脚本与研究者无需运行本仓库服务器或任何 LLM，即可直接消费完整静态数据契约。

### 静态数据接口清单

| 接口                                       | 说明                                                                                                        |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `/data/manifest.json`                      | 权威索引：数据集地址、SHA-256 指纹、Schema、文档与已知局限                                                  |
| `/data/summary/index.json`                 | 精简预聚合切片（`facilities-distribution.json`、`policies-index.json`、`countries-brief.json`）             |
| `/data/context/index.json`                 | 20 个双语政策与政策族上下文包（JSON + Markdown，`record_summary`）                                          |
| `/data/evidence/index.json`                | 12 个已核验的冻结官方原文证据包与 14 个人工核验锚点（`historical_snapshot`）                                |
| `/data/discovery/catalog.json`             | 14 条来源发现目录，覆盖公开冻结 HTML 快照与私有 PDF 元数据                                                  |
| `/data/policies.json`                      | 130 条政策记录（含双语元数据、来源与分析维度）                                                              |
| `/data/facilities.json`                    | 1,110 条设施记录（含能力、状态、坐标、精度与元数据）                                                        |
| `/data/countries.json`                     | 65 个国家治理档案与监管支柱                                                                                 |
| `/data/relationships.json`                 | 4,801 条类型化设施—政策关联（`link_type`、可空 `relation_subtype`、证据与审核状态）                         |
| `/data/passports/index.json`               | 3 份 Wave 1 项目护照（`6` 个中英 JSON 文件 · `draft`，待签核）                                              |
| `/data/policy-analysis-localizations.json` | `299/649` 条绑定英文原句证据的中文分析译文（其余 `350` 条为英文回退）                                       |
| `/data/quality.json`                       | 按实体类型拆分的核验新鲜度分布、分层指标、双语一致性、坐标精度与缺口计数                                    |
| `/data/dataset-versions.json`              | 基线归档标签、各实体核验日期范围与最近检查时间                                                              |
| `/data/release.json`                       | 构建期提交号与 manifest 指纹（生成至 `dist/data/release.json`）                                             |
| `/data/schemas/`                           | 13 个 JSON Schema（加上 `/data/discovery/catalog.schema.json`，`manifest.json` 共声明 `14` 个 Schema 入口） |
| `/llms.txt`                                | 面向 AI Agent 的简明发现文档                                                                                |
| `/llms-full.txt`                           | 完整字段、证据边界与消费文档                                                                                |
| `/api/policies.csv`                        | 130 条中文政策记录的扁平 CSV 导出                                                                           |

### 三行消费端校验命令

在仓库本地对 `public/` 静态快照执行零服务校验：

```bash
pnpm data:consume --root public
pnpm evidence:consume --root public
pnpm catalog:consume --root public
```

如需校验已上线的 GitHub Pages（与 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) 中的 `verify-live` 任务一致），可将 `--root public` 替换为 `--manifest-url https://liuh886.github.io/ccus-policy-hub/data/manifest.json`（并可按需附加 `--expect-commit <sha>`）。

### 推荐消费步骤

1. 先拉取 `/data/manifest.json`，动态获取资源路径、Schema 与 `source_db_sha256`。
2. 读取 `/data/quality.json` 与 `/data/dataset-versions.json`，确认各实体核验新鲜度、分层状态与已知缺口。
3. 优先消费 `/data/summary/`、`/data/context/` 与 `/data/evidence/`，仅在需要全量明细时再拉取大表 JSON。
4. 使用已发布的 JSON Schema（`/data/schemas/` 及 `/data/discovery/catalog.schema.json`）逐项校验。
5. 输出结论前必须检查 `link_type`、`relation_subtype`、缺失值状态与 `currentness` 标记。

---

## 作为人类研究者探索

静态站点将同一套受治理的投影呈现为五大研究模块：

1. **全球政策准入控制台：** 交互式世界地图与双语目录，呈现市场准入条件、激励机制、法律权重、审查状态、来源、时间与关联设施。
2. **全球设施情报工作区：** 地图已升级为 **MapLibre GL JS**，支持叙事地图（storymapping）与列表联动。支持按国家、区域、行业、状态与设施类型筛选，并查看记录能力、坐标精度、枢纽、运营方、合作方与溯源信息。
3. **内嵌项目护照（Wave 1 · `draft`）：** 在 Wave 1 旗舰设施详情页（`302` Hafslund Oslo Celsio、`295` Northern Lights Phase 1、`458` CF Industries blue ammonia Donaldsonville (LA)）内嵌展示，分离已核验直接证据、未核验候选与地理背景。签核队列见 [Wave 1 人工签核单](docs/project-passport-review-sheet-wave1.md)。
4. **项目记录能力增长与 2026 全球项目格局：** 时间序列按 **operation → FID → announcement** 优先级归年，并行展示 **Pipeline**（`Planned + Under construction + Operational`）与 **Committed**（`Under construction + Operational`）；快照视图展示有效项目状态构成、区域嵌套条形图及“能力 / 数量”切换，取消、暂停与退役记录单独披露。
5. **治理对标与部署比较：** 并排对比孔隙空间权利、责任转移、财务保障、审批、CO₂ 法律定位与跨境规则等监管支柱，结合 Governance–Deployment Matrix、全球成熟度视图与方法边界说明。

---

## 方法口径、关系语义与数据边界

### 能力与快照口径

- 能力优先取维护后的估算值，否则按仓库规则取公告区间；无可用能力值的记录仍计入数量视图，但在能力加总中贡献 `0 Mtpa`。
- 捕集、运输、封存与全链条记录可能属于同一条价值链的不同环节，跨类型加总得到的是分析性项目记录指标，**不是**净可交付捕集能力或净地质封存能力。
- **2026 全球项目格局**描述的是当前数据集快照状态，不代表所有项目都在 2026 年公告、开工或投运；当前状态字段也不能用于重建历史年份的真实状态。

### 地理坐标精度

根据 [`public/data/quality.json`](public/data/quality.json)：**`exact`：200**，**`state`：712**，**`country`：198**。州/省级与国家级坐标仅作可视化锚点，不得视为经核验的工厂实际坐标。

### 设施—政策关系语义

绝大多数设施—政策关联仅代表所在法域的背景信息，不构成经核验的项目专项法律适用结论。完整定义见[设施—政策关系模型](docs/facility-policy-relationship-model.md)与 [`public/data/schemas/relationship.schema.json`](public/data/schemas/relationship.schema.json)。

| `link_type`          | 实时计数（`quality.json`） | 指示性角色 | 含义                                                                          |
| -------------------- | -------------------------: | ---------- | ----------------------------------------------------------------------------- |
| `country`            |       **4,282**（`89.2%`） | 仅背景     | 同一国家法域（当前置信度 `0.3`）；不证明项目受该政策直接约束或资助            |
| `subnational_region` |                    **509** | 仅背景     | 匹配到州/省/地方区域（当前置信度 `0.75`）；仅确认地理匹配，不构成法律适用判断 |
| `sector`             |                      **0** | 预留       | 行业范围匹配类型；当前发布数据集中暂无此类记录                                |
| `evidence`           |                     **10** | 直接证据   | 存在明确且经审核的来源将政策与设施相连（`verified_project_evidence`：`10`）   |

`relationships.json` 为 `link_type = "evidence"` 定义了 5 个可空 `relation_subtype` 取值（地理与行业匹配强制为 `null`）：`funded_awarded`、`shortlisted`、`contracted`、`permitted` 与 `disclosed_use`。当前 10 条既有 SQLite `evidence` 记录的 `relation_subtype` 均为 `null`，等待人工签核后晋升。

### 显式缺失值分类（Missing-Value Taxonomy）

项目护照（`project-passport.schema.json`）将缺失与不确定性显式拆分为五类，而不是混入空值或零值：

| 状态             | 含义                                       |
| ---------------- | ------------------------------------------ |
| `unknown`        | 在当前已检视来源中尚未知晓该值             |
| `not_applicable` | 该字段不适用于当前设施或项目构型           |
| `not_disclosed`  | 相关主体或来源存在，但未公开披露该字段     |
| `conflict`       | 多个权威来源表述存在冲突，且差异已显式记录 |
| `unverified`     | 存在候选值或待核验声明，但尚未完成人工签核 |

### 三条相互独立的审核轴

- **记录审核（Record review）：** 维护者对结构化数据库记录与元数据的审查状态（`policies_reviewed: 124`，`policies_draft: 6`）。
- **锚点审核（Anchor review）：** 人工在冻结原文快照中核验过的精确引文与 UTF-16 偏移量（`12` 个证据包共 `14` 个已核验锚点）。
- **现行性（Currentness）：** 相关法律、条例或招标条款在**今天**是否依然有效。全部冻结快照均显式标注 `currentness: not_verified`（`source_currentness_verified: false`）。

**本地化覆盖：** 结构化记录保持 100% 双语一致（政策 `130/130`、设施 `1,110/1,110`、国家 `65/65`）。政策分析维度中，`299/649` 项具备绑定英文原句的中文译文，其余 `350` 项显式回退为英文（英文政策文件仅 `17` 份在原始引用来源中含中文字符，正文 `0` 份）。

---

## 路线图：计算政策观察站（Computational Policy Observatory）

> **[Research Track · post-v1.2]** 基于 SQLite SSOT 与 SHA-256 锁定静态导出的离线比较建模轨道，详见 [`docs/ROADMAP.md` §6](docs/ROADMAP.md#6-long-term-research-track-post-v12-computational-policy-observatory)。

- **三层能力演进：** 同一知识库并存三种能力——**政策数据库（Policy Database）**（在线可验证语料）、**政策观察站（Policy Observatory）**（制度比较与机制解释，`O0–O3`）与**政策实验室（Policy Laboratory）**（离线反事实推演与贝叶斯更新，`O4`）。

- **核心研究问题：** _“How do different configurations of policy instruments and institutional arrangements shape the deployment pathways of carbon capture, utilization and storage across jurisdictions?”_（不同的政策工具组合与制度安排如何塑造各法域的 CCUS 部署路径？）
- **核心假设：**
  - **H1：** 政策工具组合的一致性与核心制度完备度，比单一工具的峰值激励强度更能解释部署结果。
  - **H2：** 等效终局性（Equifinality）——不同政治经济体通过多条制度路径实现可行部署，而非单一最优模板。
  - **H3：** 在 `Announced → FID` 转化中，政策可信度与风险分配机制比名义补贴强度（`$/tCO₂`）更具预测力。
- **分阶段规划（`O0–O4`）：** `O0` 编码手册与预注册 → `O1` CAPMF-CCUS + IG-lite 锚点编码（`v1.3`）→ `O2` Gower 距离、聚类与双模网络（`v1.3–v1.4`）→ `O3` fsQCA 机制检验（`v1.4`）→ `O4` 时变生存分析与层级贝叶斯模型并归档至 Zenodo（`v1.5`）。

---

## 开发、人工审查的 AI 辅助治理与引用

### 本地启动

```bash
git clone https://github.com/liuh886/ccus-policy-hub.git
cd ccus-policy-hub
pnpm install
pnpm gen
pnpm dev
```

### 验证与生产构建

```bash
pnpm gen
pnpm lint
pnpm test
pnpm astro check
pnpm manage:db:audit:deep:check
pnpm build
pnpm search:verify
pnpm links:verify
```

### 受治理约束的内容工作流

```text
SQLite SSOT 修改
  → 深度审计与一致性检查
  → 确定性导出（Markdown、JSON、上下文包、证据包、项目护照）
  → Astro + Pagefind 生产构建与 release.json 生成
  → 消费端与链接校验
  → 人工审查与发布
```

权威事实修改必须在 SQLite（`agent/ccus-ai-agent/db/ccus_master.sqlite`）中完成，禁止直接手改生成的 `src/content/**/*.md` 或 `public/data/*.json`。Markdown 反向同步至 SQLite 仅用于迁移场景，且需显式确认。

### 人工审查的 AI 辅助维护

本项目以模型无关（model-agnostic）的方式将 AI 协作工具与仓库 Agent 纳入人工审查工作流：

- **研究与工程协作工具**辅助编写方法核查表、Schema 草案、文档草稿与人工签核单。
- **仓库 Agent** 承担聚焦修改、测试补充及 Astro / TypeScript / 数据管线 CI 排障。
- **发布门禁：** 自动化检查、负向测试与维护者人工签核共同决定证据晋升、契约变更与版本发布；严禁无人值守 LLM 直接写入 SQLite。

---

## 引用

在研究、政策分析或衍生数据集中使用 **CCUS Policy Hub** 时，请引用 Zenodo 存档：

> Liu, Z. **CCUS Policy Hub: Global Intelligence Infrastructure for Carbon Capture, Utilization, and Storage**. Zenodo. https://doi.org/10.5281/zenodo.21110615

```bibtex
@software{liu_ccus_policy_hub,
  author = {Liu, Zhihao},
  title = {CCUS Policy Hub: Global Intelligence Infrastructure for Carbon Capture, Utilization, and Storage},
  publisher = {Zenodo},
  doi = {10.5281/zenodo.21110615},
  url = {https://doi.org/10.5281/zenodo.21110615}
}
```

## 许可证

代码采用 [MIT License](LICENSE) 发布。数据记录保留原始来源归属，复用时应同时保留上述方法口径、来源说明与新鲜度限制。

---

<div align="center">
  <p><a href="https://ko-fi.com/F1F7WYJ6B">☕ 在 Ko-fi 支持 CCUS Policy Hub</a></p>
  <sub>由 <b>liuh886</b> 为全球气候与 CCUS 研究社区构建</sub>
</div>
