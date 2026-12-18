# Fabio 的 AI 开发工作流与 Agent 架构

**决策记录 v1.1 · 2026-12-17 · Antigravity 融合试行版（兼容 Claude Code、Codex）**

> 给接手的 AI：本文由 `v1.0` 升级而来，已在 `fabioLiang/silverfix` 上启动首次真实试行。请先读第 1、2、3 节理解「决策层与执行层严格分离」红线，再按仓库内最新可恢复现场表（如 [`docs/tickets/M5-M7.md`](../tickets/M5-M7.md)）恢复状态。未经用户明确授权，严禁向 `main` 分支推送代码、合并 PR、扩大权限或修改全局规则。

---

## 1. 最终决定

**一个用户入口，决策层与执行层严格分离，一份仓库内可恢复的项目记录，按任务需要动态组织专职执行与独立复核。**

- **用户（Fabio）**：用自然语言描述目标，拍板产品方向、关键取舍、外部写入（如 GitHub Push / PR 合并）与里程碑验收。
- **Control Plane（Coordinator · 主会话）**：唯一用户交互入口，**永不进入开发区**。只负责需求澄清、消息分流、契约冻结、拆解派单、状态汇总、验收把关与定时巡检触发。哪怕是修改文档、更新工单或极小修复，也统一委派给专职下层执行者（如 `quick-worker` / `docs-worker`），确保主会话上下文干净、随时可响应用户。
- **Execution Plane（Labor Subagents · 劳动层）**：在严格互斥的目录 Mandate 内异步执行编码、脚本、文档或只读验证工作，完成后仅向 Coordinator 回传精炼结果与可验证证据。
- **当前状态**：`v1.1` 为 Antigravity 融合试行版，已完成 `fabioLiang/silverfix` 的 Phase 0 与 M5 实战（S1、S2 均已实测 PASS，S3 已完成部分恢复实测）。由于 S3 完整跨会话及周一 Cron 自动唤醒演练尚待补齐，目前暂保持 `v1.1` 试行状态，待周一触发及 M6 补齐 S3 完整实测后再决定是否固化为 `v2.0` 并推广至个人全局配置。

---

## 2. 系统全景架构（Control / Execution 分离与反馈闭环）

```mermaid
flowchart TB
    User["用户 Fabio (唯一决策拍板人)"]

    subgraph ControlPlane["Control Plane · 决策与调度层 (永不直接写源码/跑重构建)"]
        Coord["Coordinator (主会话唯一入口)"]
        Router["Message Router (咨询 / 查进度 / 改需求 / 新任务)"]
        Cron["原生 Cron 触发器 (每周一 09:00 · 恢复主会话)"]
        Coord --- Router
        Cron -->|"定时唤醒"| Coord
    end

    subgraph RepoTruth["Repo Truth · 仓库真相源 (脱离聊天可恢复)"]
        AgentsMD["AGENTS.md (精简铁律)"]
        Roadmap["docs/v2-roadmap.md"]
        Tickets["docs/tickets/M5-M7.md (可恢复现场表 + 工单)"]
        Scripts["scripts/verify-gates.sh & scripts/gh-pulse.sh"]
    end

    subgraph ExecutionPlane["Execution Plane · 劳动执行层 (互斥 Mandate 并行)"]
        QuickW["quick-worker (小修复 / 脚本 / 工单更新)"]
        DocsW["docs-worker (架构与双语文档)"]
        CoreW["engine / exif / ui / pipeline workers (功能开发)"]
        Verifier["verifier-worker / qa-visual-verifier (只读复核 + 门禁实测)"]
    end

    subgraph GitHubLoop["GitHub 反馈与安全边界"]
        GHPulse["只读巡检: Issues / PR / CI + 8 核心竞品"]
        DraftPR["代码变更一律走独立分支 + Hard Gates + Draft PR"]
    end

    User <-->|"自然语言目标 / 验收 / 拍板"| Coord
    Coord -->|"冻结契约 + 派发互斥 Mandate"| QuickW & DocsW & CoreW
    QuickW & DocsW & CoreW -->|"回传产物清单"| Verifier
    Verifier -->|"回传门禁全绿证据"| Coord
    QuickW -.->|"周一执行 gh-pulse.sh (只读)"| GHPulse
    GHPulse -.->|"结构化迭代简报"| Coord
    CoreW -.->|"仅在用户授权后推送分支"| DraftPR
    DraftPR -.->|"人工 Review 后合并 main"| User
    ExecutionPlane <--> RepoTruth
```

---

## 3. 职责边界、消息分流与自动化闭环

### 3.1 Control Plane vs. Execution Plane 严格分离红线

| 角色 / 层级 | 允许动作 | 严格禁止 |
| :--- | :--- | :--- |
| **Coordinator（决策层）** | 需求澄清、消息分流、定义/派发 Subagent、追踪进度、汇总验收简报、配置原生 Cron 触发器、读取关键状态文件 | 直接编写/修改业务代码或文档、在主会话直接跑重型构建/测试、未经授权执行 `git push main` |
| **`quick-worker`（轻量执行者）** | 极小 Bug 修复、单文件脚本（如 `scripts/*.sh`）、工单状态更新、执行只读 `gh-pulse.sh` 巡检 | 越界修改其他 Worker 的核心业务目录 |
| **专职开发 Workers**（`engine` / `exif` / `studio-ui` / `pipeline` / `docs`） | 在各自独占 Mandate 目录内实现功能、编写单元测试与文档 | 修改契约冻结文件（未获 Coordinator 批准）或越界写入 |
| **`verifier-worker` / `qa-visual-verifier`** | **严格只读源码**，执行 `bash scripts/verify-gates.sh`、实机浏览器 QA、交叉校验文档链接与验收条件 | 直接修改任何源码或文档（发现缺陷必须退回 Coordinator 重新派单） |

### 3.2 消息分流纪律（Message Router）

当执行层正在后台推进任务（例如 M5 的 `T5.1` 无损 EXIF/ICC 回写）时，Coordinator 必须显式区分四类用户输入：

1. **临时咨询**（如「为什么选纯净 TS 写 ICC 注入器而不用某 GPL 库？」）：直接基于架构文档回答，不中断后台执行者。
2. **状态查询**（如「M5 现在做完多少？」）：读取 `docs/tickets/M5-M7.md` 与已回传证据，严格区分「已验证通过」「进行中」与「未知状态」。
3. **需求变更**（如「导出时必须把 EXIF Orientation 重置为 1 防止双重旋转」）：先更新对应工单验收条件，再通知受影响的 Worker 调整实现并补测，不假定后台自动感知。
4. **新独立任务**（如「顺便把周一巡检脚本加一个竞品仓库」）：创建独立子任务，核对文件 Mandate 无冲突后再派给 `quick-worker`。

> 旁支聊天中的意见只有在明确转交后才作为主项目变更；接收方必须确认收到并指出受影响的任务编号。

### 3.3 每周一 09:00 GitHub 反馈与竞品巡检闭环（Draft PR 安全边界）

- **触发节奏**：通过 Antigravity 原生定时任务（Cron `0 9 * * 1`，用户本地时区，恢复当前 Coordinator 对话）每周一上午 09:00 自动唤醒一次，避免高频打扰。
- **执行方式**：Coordinator 派 `quick-worker` 运行只读脚本 `bash scripts/gh-pulse.sh`，采集：
  1. `fabioLiang/silverfix` 本周新增 Open Issues、Open PRs 及最近 5 次 GitHub Actions CI 状态；
  2. 8 个核心竞品仓库的最新 Star、最近推送时间与最新 Release 动态。
- **汇报与安全红线**：
  - Coordinator 结合 `docs/tickets/M5-M7.md` 现状输出精炼的《周一 GitHub 反馈与竞品迭代简报》，提出可选的优先级微调建议。
  - **Draft PR 安全边界**：任何涉及代码修改的自动化或半自动化任务，一律走独立特性分支 + `bash scripts/verify-gates.sh` 全绿 + **Draft PR**；**未经 Fabio 明确拍板，绝不直接推送 `main`、绝不自动合并 PR、绝不发起大范围架构改动**。

---

## 4. 可直接复用的工作规则（继承自 v1.0 并对齐严格分离）

以下规则精简融合于仓库根目录 [`AGENTS.md`](../../AGENTS.md)，避免在上下文中整份重复加载本文：

1. **先查现状再行动**：先核对仓库状态、已有约束与可恢复现场表。只追问会显著改变结果的问题并提供合理默认值；复杂任务先列可验证的完成条件。
2. **决策与执行分离**：主会话（Coordinator）负责整合与把关，不直接修改源码或文档；所有开发、文档、脚本与轻量修复统一委派给对应 Mandate 的下层 Worker（小活派 `quick-worker`）。环境不允许委派时再显式说明限制并顺序执行。
3. **先冻结契约再并行**：并行写入前必须先冻结共享契约（如 `packages/core/src/types/index.ts`），并为每个并行 Worker 分配**严格互斥的目录 Mandate**，杜绝写冲突。
4. **仓库内可恢复记忆**：长任务在 `docs/tickets/M5-M7.md` 顶部维护目标、分支、最新 Commit、进度、证据与下一步。恢复会话时先核对代码、Git 状态与门禁结果，未经确认的旧摘要只作线索。
5. **失败止损与边界尊重**：失败时定位根因调整方案；重复失败且无新证据时立即停止无效重试，如实报告阻塞与可选路径。严格尊重权限、预算与 MIT 洁净室边界。
6. **独立复核与硬门禁**：重要变更由只读 `verifier-worker` / `qa-visual-verifier` 跑通 `bash scripts/verify-gates.sh` 与实机浏览器 QA；不得降低验收标准来宣布完成。
7. **中文精炼汇报与外部安全**：用简体中文汇报进展、风险、必要决策与最终证据。未经授权不向远端 `main` 推送、不对外发布、不扩大权限、不覆盖全局规则。
8. **小步演进与可回滚**：记录重复出现的流程问题，每次只改一项规则并在同一基线复测；避免为单点小活引入过度流程。

---

## 5. Antigravity 平台实测边界（与 Codex / Claude Code 对照）

在 `fabioLiang/silverfix` 上实测 Antigravity 环境后，确认以下平台真实边界（诚实记录未知项，不凭空假设）：

| 维度 | Antigravity 实测现状 | 工程对策 |
| :--- | :--- | :--- |
| **工作区隔离** | Subagent 默认以共享工作区（`inherit` 模式）运行，无原生 per-subagent git worktree 自动隔离 | **契约先冻结 + 严格互斥目录 Mandate**（例如 `docs-worker` 只写 Markdown，`quick-worker` 只写 `scripts/`），从制度上保证零冲突 |
| **交互与可观测性** | 单一主会话对话 UI，下层 Subagent 以可折叠卡片形式呈现；Coordinator 保持安静简洁，用户无需逐个盯盘 | 严格分离保证 Coordinator 对话框始终只呈现关键决策、简报与最终证据 |
| **定时自动化** | 原生支持 Cron Trigger 并可选择恢复当前 Coordinator 对话 | 落地每周一 09:00 只读巡检闭环（`gh-pulse.sh`），安全门禁兜底 |
| **Token / 额度遥测** | **未知**（当前平台未向 Agent 暴露精确单次 Subagent Token 消耗明细） | 评估表中所有无法直接采集的 Token 指标如实填「未知」，不跨平台臆测换算 |
| **多平台兼容** | 同一套 `AGENTS.md` + `docs/tickets/` 仓库真相源可无缝被 Codex、Claude Code 读取接手 | 同一轮里程碑只指定一个平台担任整合者，交接时先核对 Git 现场与 `verify-gates.sh` |

---

## 6. 项目如何脱离聊天持续推进

优先复用仓库现有任务看板（当前主线为 [`docs/tickets/M5-M7.md`](../tickets/M5-M7.md) 顶部的**可恢复项目现场表**），不在仓库外维护孤立状态。每次里程碑、重要变更或跨会话交接时更新以下核心字段：

| 字段 | 说明与要求 |
| :--- | :--- |
| **当前分支与最新 Commit** | 记录真实 `git branch --show-current` 与 `git rev-parse --short HEAD` |
| **活跃阶段与工单** | 当前所处 Phase / Milestone 及正在推进或阻塞的 Ticket ID |
| **Hard Gate 状态** | 最近一次 `bash scripts/verify-gates.sh` 与浏览器 QA 的真实通过/失败证据 |
| **目标与边界** | 本阶段不可突破的红线（如 MIT 洁净室、零二次压缩、Draft PR 安全门禁） |
| **关键决策与阻塞** | 已拍板取舍、未决阻塞及需用户确认事项 |
| **下一步动作** | 接手方恢复现场后应立即执行的第一个确定步骤 |

> 交接准则：接手方先核对当前分支、未提交修改（`git status --short`）、已有产物和 `verify-gates.sh` 结果，确认上一步是否已产生副作用，再恢复执行。

---

## 7. 如何判断值得升级（绑定 SilverFix M5 的 3 场景实测表）

为避免架构空转，`v1.1` 已通过 **SilverFix Phase 0 与 M5 实战** 检验，当前已回填 S1、S2 全量实测及 S3 部分恢复实测数据。**由于 S3 完整跨会话与周一 Cron 自动唤醒演练尚未完成，当前暂保持 `v1.1` 试行状态；待 S3 完整跨会话/Cron 演练完成并确认综合收益为正后，再正式升级为 `v2.0`**：

| 场景 | 绑定 SilverFix 真实任务 | 预期效果（Expected） | 实测结果（Measured · Phase 0 / M5–M7 实测） | 人工介入次数 | 总耗时 | Token / 额度用量 | 恢复与回归结论 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S1 · 轻量任务** | 滑块双击重置 / 单个脚本或文档小修（派 `quick-worker`） | Coordinator 不污染上下文；单次派单快速收口，无过度规划开销 | `PASS` — `quick-worker` 独立交付 `verify-gates.sh` & `gh-pulse.sh`（耗时 ~1 min，零污染主会话）；M5 `SliderControl` 双击重置（`44 → 20 → 60`）实机通过 | 0（Phase 0 一次批准） | ~1 min（脚本）/ 纳入 M5 | 未知（平台未暴露） | 轻活派 `quick-worker` 效果良好，无过度规划开销 |
| **S2 · 跨模块并行功能** | M5 并行推进 `T5.1`（EXIF/ICC 无损回写）+ `T5.2`（Display P3 & 双字体栈）+ `T5.3`（逐张样式 & ZIP 拖入）；延伸验证 M6 + M7 全量 v2.0 瀑布流 | 契约冻结 + 互斥 Mandate 实现 0 文件冲突；`verifier-worker` 独立发现潜在回归 | `PASS` — **M5**：Wave 1 冻结契约（`50/50` 单测）→ Wave 2 三路并行（`engine-worker` `60/60`、`pipeline-worker`、`studio-ui-worker`）实现 **0 文件冲突**，`verifier-worker` 4/4 门禁绿灯、导出 JPEG `APP1`（`372B` 字节一致、`Orientation: 1`）通过。**M6 + M7 延伸实测**：Wave 1（`exif-assets-worker`）→ Wave 2（`core-engine-v2-worker`，`88/88` 核心单测）→ Wave 3 并行（`pipeline-worker` + `studio-ui-worker`，`323/323` i18n 键对齐）→ Wave 4（`verifier-worker` 4/4 门禁 + 实机浏览器 QA 0 报错）全程同样保持 **0 文件冲突** | 0（全自动交差） | ~22 min（M5 含构建与真机 QA）；M6+M7 全瀑布流无冲突收口 | 未知（平台未暴露） | 契约先冻结 + 互斥 Mandate 并行在 M5 与 M6+M7 连续复验收益显著 |
| **S3 · 中断、变更与跨会话恢复** | M5 执行中途插入临时提问、追加一项验收条件（如 Orientation=1 强制校验），并经周一 Cron 或新会话恢复 | 临时提问不打断主线；变更准确传达至目标 Worker；新会话凭 `M5-M7.md` 无遗漏恢复 | `部分实测（待完整跨会话演练）` — 实测了子代理异步执行期用户插话分流、Phase 0 Draft PR 后跨阶段按 `M5-M7.md` 恢复及 `quick-worker` Mandate 冲突的无缝转交；仍待周一 `09:00 Australia/Sydney` Cron 自动唤醒实测完成后再评估正式晋级 `v2.0` 工作流 | 1（确认开始并切换 Sydney 时区） | 待完整跨会话测量 | 未知（平台未暴露） | 状态恢复有效，待周一 `09:00 Australia/Sydney` Cron 实测闭环 |

**升级 `v2.0` 采用标准**：
1. 必须先满足全部关键验收条件、MIT 合规边界与 Draft PR 安全红线；
2. 若 S1 显示轻量任务派单开销过大，则微调 `quick-worker` 提示模板而非破坏分离原则；
3. 每次仅调整一项规则并在同一类任务复测，未验证改动保留在项目试验范围，不贸然覆盖个人全局配置；
4. **当前晋级结论**：尽管 M5–M7 均已验证 S2 零冲突并行闭环，在 S3 完成周一 `09:00 Australia/Sydney` Cron 自动唤醒观察与完整跨会话演练前，晋级 `v2.0` 工作流仍处于**待定状态（Pending）**，暂保持 `v1.1` 试行运行。
