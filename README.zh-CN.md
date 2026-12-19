<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/hero-light.svg" />
  <img alt="SilverFix — 100% 纯前端摄影 EXIF 装裱水印工作台" src="./docs/assets/hero-dark.svg" width="100%" />
</picture>

<br /><br />

[![Live Studio](https://img.shields.io/badge/在线工作台-立即体验-181A20?style=flat-square&logo=githubpages&logoColor=white)](https://fabioliang.github.io/silverfix/)
[![CI](https://img.shields.io/github/actions/workflow/status/fabioLiang/silverfix/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/fabioLiang/silverfix/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-C9A87C?style=flat-square)](./LICENSE)
[![Privacy](https://img.shields.io/badge/隐私-100%25_纯前端本地-2EA043?style=flat-square)](#why-silverfix)
[![Brands](https://img.shields.io/badge/品牌徽标-22_品牌_%C2%B7_44_SVGs-3D6B99?style=flat-square)](#brands)
[![Presets](https://img.shields.io/badge/预设与引擎-22_预设_%C2%B7_8_引擎-8C6A4A?style=flat-square)](#showcase)
[![Tests](https://img.shields.io/badge/单元测试-108_项通过-2EA043?style=flat-square)](#technical-reference)
[![GitHub Stars](https://img.shields.io/github/stars/fabioLiang/silverfix?style=social)](https://github.com/fabioLiang/silverfix)

<p>
  开源、零上传的摄影 EXIF 装裱水印工作台——元数据解析、自适应暗房背景柔化与高清无损成片合成全部在浏览器本地完成。
</p>

<p>
  <a href="https://fabioliang.github.io/silverfix/"><strong>打开在线工作台</strong></a>
  &nbsp;·&nbsp;
  <a href="#showcase"><strong>效果展示</strong></a>
  &nbsp;·&nbsp;
  <a href="#desktop-app"><strong>桌面版 Beta</strong></a>
  &nbsp;·&nbsp;
  <a href="#recent-updates"><strong>最近更新</strong></a>
  &nbsp;·&nbsp;
  <a href="#brands"><strong>支持品牌</strong></a>
  &nbsp;·&nbsp;
  <a href="#quick-start"><strong>快速开始</strong></a>
  &nbsp;·&nbsp;
  <a href="#roadmap"><strong>路线图</strong></a>
</p>

<p>
  <a href="./README.md">English</a> | <strong>简体中文</strong>
</p>

</div>

---

<a id="studio-preview"></a>

## 暗房工作台预览

在 **18% 校准灰暗房深色** 与 **无漂白艺术相纸浅色** 主题间一键切换，配备 Web Worker 实时渲染、画布缩放平移以及可拖拽「前后对比」帘幕。

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/studio-dark.webp" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/studio-light.webp" />
    <img alt="SilverFix 暗房三栏工作台界面" src="./docs/assets/studio-dark.webp" width="100%" />
  </picture>
</div>

<details>
  <summary><strong>📱 查看移动端布局（&lt;1024px 底部抽屉交互）</strong></summary>
  <br />
  <div align="center">
    <img alt="SilverFix 移动端响应式底部 Dock 界面" src="./docs/assets/studio-mobile.webp" width="260" />
    <br />
    <sub>为触屏优化的底部导航栏，轻松切换胶片条、预设库、内联 EXIF 编辑器与导出面板。</sub>
  </div>
</details>

---

<a id="why-silverfix"></a>

## 为什么选择 SilverFix？

| | | |
| :--- | :--- | :--- |
| **🔒 零上传本地隐私**<br />所有 EXIF 解析、模糊计算、排版与 Canvas 合片均通过 Web Worker 与 IndexedDB 在浏览器本地执行，原始摄影作品永不离开设备。 | **🎞️ 无损 EXIF / ICC 与 3D LUT**<br />单次 Canvas 编码结合纯 TS 二进制 `APP1`（EXIF，`Orientation=1` 防双旋，默认抹除 GPS）与 `APP2`（ICC）回写，支持 Display P3、Ultra HDR 保留与 `.cube` 3D LUT 胶片调色。 | **🖼️ 8 大装裱引擎 · 22 款预设**<br />涵盖经典柔化相框、徕卡/小米分栏底栏、MMCQ 主色色卡、35mm 胶片齿孔框、拍立得、Liquid Glass、角标极简，以及全新 **自由拖拽画布** 与传统中文印章。 |
| **🏷️ 22 品牌 · 44 枚矢量 SVG**<br />内置 22 个相机、镜头、无人机、运动相机与手机品牌的深/浅双色画布安全矢量徽标，并支持在 IndexedDB 中上传保存自定义 SVG/PNG 徽标。 | **📦 批量 ZIP / 剪贴板粘贴与九宫格**<br />支持 `Ctrl/Cmd+V` 粘贴导入、拖入文件夹、PKZIP 压缩包、HEIC 及零 WASM 相机 RAW 快速预览；支持批量 ZIP、本地目录直写、一键 **复制成片** 与 3×3 九宫格切图。 | **🌐 离线 PWA、二维码分享与快捷键**<br />可安装的离线 PWA，支持 `中文 / EN` 切换、离线 274 城 GPS `{Location}` 地名、零后端短链/二维码预设分享、40 步撤销重做与暗房快捷键体系。 |

---

<a id="showcase"></a>

## 装裱引擎效果展示

以下 6 张成片均由 SilverFix 真实管线基于内置样张直接渲染导出：

<table>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-centered-blur.jpg" alt="居中柔化相框（Sony α7M4 样张）" width="100%" /><br />
      <strong>居中柔化相框（Centered Blur）</strong><br />
      <sub>三轮 O(W×H) 自适应柔化背景与圆角立体投影</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-split-bar.jpg" alt="经典分栏底栏（Canon EOS R5 样张）" width="100%" /><br />
      <strong>经典分栏底栏（Split-Bar）</strong><br />
      <sub>满幅徕卡/小米风格白底栏与严谨 EXIF 参数对齐</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-palette-bar.jpg" alt="主色色卡相框（Sony α7M4 样张）" width="100%" /><br />
      <strong>主色色卡（Palette Bar）</strong><br />
      <sub>交互式 MMCQ 主色调提取色块与 Hex 色值标注</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-film-35mm.jpg" alt="35mm 胶片相框（Nikon Z 6 II 样张）" width="100%" /><br />
      <strong>35mm 胶片框（Film Frame）</strong><br />
      <sub>胶片齿孔边框、Kodak Portra 卷标与确定性细腻颗粒</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-liquid-glass.jpg" alt="液态毛玻璃胶囊（Canon EOS R5 样张）" width="100%" /><br />
      <strong>液态毛玻璃（Liquid Glass）</strong><br />
      <sub>半透明磨砂胶囊轻盈悬浮于高清画面之上</sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/showcase-color-walk.jpg" alt="色带漫步标题框（Sony α7M4 样张）" width="100%" /><br />
      <strong>色带漫步（Color Walk）</strong><br />
      <sub>杂志感提取色带搭配自定义标题与拍摄时间</sub>
    </td>
  </tr>
</table>

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/assets/showcase-v3-lut-seal.jpg" alt="3D LUT Portra 400 与传统朱文印章（Sony α7M4 样张）" width="100%" /><br />
      <strong>3D LUT 胶片调色 + 中文印章</strong><br />
      <sub><code>Portra 400</code> <code>.cube</code> 色彩模拟叠加传统红色朱文印章（<code>银盐</code>）</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/assets/showcase-v3-freeform.jpg" alt="自由拖拽画廊画布（含 Sony 徽标、EXIF 参数与朱文印章）" width="100%" /><br />
      <strong>自由拖拽编辑画布（Freeform）</strong><br />
      <sub>磁吸辅助线、可拖拽缩放的徽标 / EXIF 图层与朱文印章（<code>银盐手作</code>）</sub>
    </td>
  </tr>
</table>
</div>

<sub>另含 <strong>角标极简（Corner Minimal）</strong>——共 8 套排版引擎与 22 款精选预设，全部支持深度定制、短链/二维码分享与 <code>.silverfix.json</code> 导入导出。</sub>

---

<a id="desktop-app"></a>

## 桌面客户端（Beta · Tauri v2）

SilverFix 现已推出轻量级 **Tauri v2** 原生桌面工作台（`v3.0.0-beta.1`）——与网页版完全复用同一套 React 19 UI 和 `@silverfix/core` 内核，并融合原生系统能力。

| 平台 | 安装包格式 | 核心亮点 |
| :--- | :--- | :--- |
| **macOS** *（Apple Silicon）* | `.dmg` | **监听目录自动装裱（Watch Folder）** —— 将照片拖入指定输入目录，自动渲染输出成片 |
| **Windows** *（x64）* | `.msi` / `.exe` | **原生系统字体读取** —— 直接在工作台内枚举并选用本机已安装的系统字体家族 |
| **Linux** *（x64）* | `.AppImage` / `.deb` | **零 UI 重复实现** —— 直接封装 `apps/web/dist`，配合原子落盘与防路径穿越安全导出 |

<p align="center">
  <a href="https://github.com/fabioLiang/silverfix/releases"><strong>下载桌面版 Beta（Releases）</strong></a>
  &nbsp;·&nbsp;
  <a href="./apps/desktop/README.md"><strong>桌面端架构与构建指南</strong></a>
</p>

---

<a id="brands"></a>

## 支持品牌（22 品牌 · 44 枚矢量 SVG）

每个内置品牌均配备成对的 **深色** 与 **浅色** 画布安全矢量 SVG，通过 ITU-R BT.709 亮度检测自动匹配背景对比度：

| 类别 | 数量 | 内置矢量品牌徽标 |
| :--- | :---: | :--- |
| **相机** | `12` | Canon · Sony · Nikon · Fujifilm · Leica · Hasselblad · Panasonic · Olympus · Pentax · Ricoh · Sigma · Kodak |
| **光学 / 无人机 / 运动相机** | `4` | ZEISS · DJI · Insta360 · GoPro |
| **智能手机** | `6` | Apple · Xiaomi · vivo · OPPO · HUAWEI · Samsung |

> **未找到你的设备徽标？** 直接在工作台中上传自定义 SVG 或 PNG 徽标，它将保存在本地 IndexedDB 中并在批量导出时自动生效。

---

<a id="recent-updates"></a>

## 最近更新

### v3.0.0-beta.1 *（最新）*
- **更新日期**：`2026-12-19`
- **更新内容**：
  - **Tauri v2 原生桌面版 Beta（`apps/desktop`）**：跨平台轻量桌面壳直接复用 `apps/web/dist`（`frontendDist: "../../web/dist"`），实现零 UI 代码重复。
  - **监听目录自动装裱与系统字体**：集成 `notify` + `notify-debouncer-mini`（500 ms 防抖，覆盖常规位图与 RAW 格式）、`fontdb` 本机系统字体枚举以及带路径穿越防护的原子临时文件安全导出。
  - **纯网页零负担与跨平台 CI**：按需懒加载 `@tauri-apps/api` 桥接层确保纯 Web 端零额外体积；GitHub Actions 发布流水线自动构建 macOS（Apple Silicon）、Windows（x64）与 Linux 安装包。
  - **质量门禁**：**11/11** 项 Rust 单元测试通过、**108/108** 项核心单元测试通过，中英双语 i18n 键 **454/454** 完全对齐。

### v3.0
- **更新日期**：`2026-12-19`
- **更新内容**：
  - **自由拖拽画布与 22 款预设**：全新 `FreeformOverlay` 交互式自由画布编辑器，支持磁吸参考线、角点等比缩放、方向键微调及 4 类可移动图层（**文字**、**品牌徽标**、**色卡条**、**印章**），新增 2 款自由排版预设（共 **8 大引擎 / 22 款精选预设**）。
  - **3D LUT `.cube` 胶片调色**：纯 TS 三线性插值 `.cube` LUT 调色引擎，内置 **6 款胶片风格**（含 `Portra 400`），并支持通过 IndexedDB 持久化导入自定义 `.cube` 文件。
  - **传统中文印章落款**：矢量级清晰红色印章渲染器，支持 **朱文（`zhuwen`）** 与 **白文（`baiwen`）** 两种篆刻风格以及 1–4 字竖排自右向左排版。
  - **零后端预设分享短链与离线二维码**：基于 `lz-string` 将任意预设压缩编码为 URL Hash 分享链接，并按需懒加载 `qrcode` 生成离线二维码，导入时通过 `validatePresetJson` 严格校验。
  - **暗房效率与历史记录**：支持剪贴板粘贴导图（`Ctrl/Cmd+V`）、一键 **复制成片（Copy Image）**、**40 步撤销/重做** 历史栈以及基于 `tinykeys` 的暗房快捷键体系（含按住 `Space` 实时对比原图与 `?` 速查弹窗）。
  - **质量门禁**：**108/108** 项核心单元测试通过，中英双语 i18n 键 **418/418** 完全对齐。

### v2.1
- **更新日期**：`2026-12-19`
- **更新内容**：
  - **构建与包体积优化**：引入 Rollup 手动分包策略，主应用包体积由 `609 kB` 降至 `310 kB`，实现 **零 Vite 构建警告**。
  - **新增 6 大品牌矢量徽标**：新增 **HUAWEI（XMAGE）**、**Insta360**、**ZEISS**、**Samsung**、**GoPro** 与 **Kodak**，内置徽标扩展至 **22 品牌 / 44 枚深浅双色 SVG**。
  - **画廊级双主题主页重构**：全新深浅双色矢量 Hero 横幅、真实桌面/浅色/移动端实机截图、6 引擎成片展陈画廊、折叠式技术文档与 M8–M10 工单看板。

### v2.0
- **更新日期**：`2026-12-18`
- **更新内容**：
  - **7 大装裱引擎与 20 款精选预设**：新增 `Palette Bar`（交互式 MMCQ 色卡）、`Color Walk`、`35mm 胶片 / 拍立得 / 极细画廊框`、`Liquid Glass` 与 `Corner Minimal`。
  - **无损元数据与广色域**：纯 TS 二进制 EXIF/ICC 回写（强制 `Orientation=1`、默认抹除 GPS 隐私）、Display P3 广色域画布管线、Ultra HDR Gain Map 保留、渐进降采样锐化与确定性胶片颗粒。
  - **专业导入、离线 GPS 与社媒切图**：支持 PKZIP 拖入导入、零 WASM RAW 内嵌预览（`.CR3`/`.NEF`/`.ARW`/`.RAF`/`.DNG`）、原生 HEIC 解码、按需懒加载离线 274 城 GPS `{Location}` 地名与 3×3 九宫格 ZIP 切图导出。
  - **暗房操作体验**：中英双字体栈搭配、单张照片独立样式覆写与 **「同步至全部（Sync to All）」**，以及滑块双击一键复位。

<details>
  <summary><strong>v1.0</strong> — <code>2026-12-15</code>（首个版本 · M1–M4）</summary>
  <ul>
    <li><strong>100% 纯前端暗房工作台</strong>：零上传浏览器本地管线，支持单次无损 Canvas2D 合片与三轮可分离 BoxBlur 柔化。</li>
    <li><strong>双经典引擎与 6 款内置预设</strong>：居中柔化相框与经典分栏底栏（徕卡/小米风格），内置 16 品牌 32 枚矢量徽标、15 项 EXIF 规范化解析与内联实时编辑器。</li>
    <li><strong>自定义资产与批量工作流</strong>：可视化模板与自定义字段编辑器、IndexedDB 本地持久化（字体/徽标/预设）、多 Worker 并发批量 ZIP / File System Access 目录导出、中英双语界面与移动端 PWA。</li>
  </ul>
</details>

---

<a id="technical-reference"></a>

## 技术参考

<details>
  <summary><strong>🏗️ 运行时架构图</strong></summary>
  <br />

```mermaid
flowchart TD
    UI["浏览器工作台 UI<br/>(React 19 · CSS Design Tokens · useSyncExternalStore)"]
    IDB["IndexedDB + localStorage<br/>(字体 · 徽标 · 预设 · 配置)"]
    PW["预览 Web Worker<br/>(最新优先 · ≤1600px)"]
    EP["导出 Worker 池<br/>(min(cores, 4) · 原始全分辨率)"]
    CORE["@silverfix/core<br/>(与框架解耦的纯 TypeScript 内核)"]
    EXIF["1. EXIF / RAW / ICC / Ultra HDR<br/>(exifr · 无损二进制回写)"]
    BLUR["2. 背景引擎<br/>(三轮 BoxBlur · MMCQ · BT.709)"]
    GEO["3. 8 套排版几何引擎<br/>(含自由画布 + 显存安全熔断)"]
    COMP["4. 单次合片器<br/>(Display P3 · 3D LUT · 印章 · 轻度锐化)"]
    ENC["5. 最终编码器<br/>(JPEG / PNG / WebP Blob)"]
    OUT["导出适配器<br/>单文件下载 · 复制成片 · 纯 TS PKZIP · 目录直写 · 九宫格"]

    UI <--> IDB
    UI --> PW
    UI --> EP
    PW --> CORE
    EP --> CORE
    CORE --> EXIF --> BLUR --> GEO --> COMP --> ENC --> OUT
```

</details>

<details>
  <summary><strong>📁 Monorepo 目录结构</strong></summary>
  <br />

```text
silverfix/
├── .github/workflows/       # CI（ci.yml）、Pages 部署（deploy-pages.yml）与桌面端发布（desktop-release.yml）
├── docs/
│   ├── agent-workflow/      # Agent 工作流架构决策（v1.1）
│   ├── assets/              # 深浅双色 SVG 横幅、工作台实机截图与 6 引擎展示成片
│   ├── tickets/             # 里程碑工单看板（M1–M4、M5–M7、M8–M10）
│   └── v2-roadmap.md        # SilverFix v2.0 产品与技术路线图
├── scripts/                 # 统一 Hard-Gate 校验脚本（verify-gates.sh）与只读巡检脚本
├── packages/
│   └── core/                # @silverfix/core — 与框架解耦的纯 TS 渲染与 EXIF 内核
│       ├── src/types/       # 共享不可变契约与预设 Schema（v1 | v2）
│       ├── src/exif/        # exifr 解析、22 品牌注册表、无损 EXIF/ICC/Ultra HDR、RAW 与离线 GPS
│       ├── src/color/       # 3D LUT（.cube）三线性调色引擎与 6 款内置胶片风格
│       ├── src/blur/        # 三轮 O(W×H) BoxBlur、MMCQ 主色与 BT.709 自动对比度
│       ├── src/layout/      # 8 套排版引擎（含自由画布）、九宫格切图与显存安全护栏
│       ├── src/render/      # 画廊/自由画布/印章渲染、Display P3、渐进降采样与单次合片
│       ├── src/presets/     # 22 款内置预设、validatePresetJson 与 lz-string 分享编解码
│       └── tests/           # Vitest 单元测试套件（108 项核心测试通过）
├── apps/
│   ├── web/                 # @silverfix/web — React 19 + Vite 6 暗房工作台、Worker 与 PWA
│   │   └── public/logos/    # 44 枚画布安全深/浅双色 SVG 品牌徽标（22 品牌）
│   └── desktop/             # [Beta] Tauri v2 原生桌面壳，复用 apps/web/dist（11 项 Rust 测试）
├── DESIGN_SYSTEM.md         # 视觉方向与 CSS Design Token 隔离规范
├── ARCHITECTURE.md          # 产品与技术架构参考文档
├── AGENTS.md                # Multi-Agent 工程协作与合规指南
├── README.md
└── README.zh-CN.md
```

</details>

<a id="quick-start"></a>

<details open>
  <summary><strong>⚡ 快速开始与验证命令</strong></summary>
  <br />

```bash
# 安装工作区依赖
pnpm install

# 启动本地暗房工作台开发服务器
pnpm --filter @silverfix/web dev

# 一键运行全部 4 项硬门禁（类型检查、核心测试、根路径与 /silverfix/ 子路径构建）
bash scripts/verify-gates.sh

# 桌面版 Beta 开发 / 打包 / Rust 测试（Tauri v2）
pnpm desktop:dev
pnpm desktop:build
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml

# 或分步执行 Web/Core 检查：
pnpm -r typecheck
pnpm --filter @silverfix/core test
pnpm --filter @silverfix/web build
VITE_BASE_PATH=/silverfix/ pnpm --filter @silverfix/web build
```

</details>

<details>
  <summary><strong>📚 文档与工程链接</strong></summary>
  <br />

- **产品与运行时架构**：[ARCHITECTURE.md](./ARCHITECTURE.md)
- **视觉体系与设计令牌隔离**：[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) *(所有色彩与字体变量集中隔离于 [apps/web/src/styles/theme.css](./apps/web/src/styles/theme.css)。)*
- **Agent 工程协作指南**：[AGENTS.md](./AGENTS.md)
- **里程碑工单看板**：[M1–M4](./docs/tickets/M1-M4.md) · [M5–M7](./docs/tickets/M5-M7.md) · [M8–M10](./docs/tickets/M8-M10.md)
- **v2.0 路线图**：[docs/v2-roadmap.md](./docs/v2-roadmap.md)
- **Agent 工作流规范**：[Fabio-Agent-Architecture-v1.1.md](./docs/agent-workflow/Fabio-Agent-Architecture-v1.1.md)
- **桌面端构建指南**：[apps/desktop/README.md](./apps/desktop/README.md)

</details>

---

<a id="roadmap"></a>

## 开发路线图

- [x] **M1**：Monorepo 架构初始化、纯前端 `@silverfix/core` 内核、EXIF 规范化与矢量品牌徽标
- [x] **M2**：暗房三栏工作室 UI（深/浅双色主题）、`OffscreenCanvas` 预览 Worker、前后对比帘幕、单图 EXIF 编辑与导出
- [x] **M3**：可视化模板与自定义字段编辑器、IndexedDB 资产库、`.silverfix.json` 预设、批量 ZIP/目录导出、中英双语、移动端与 PWA
- [x] **M4**：全链路回归测试、中英双语文档、`/silverfix/` 子路径验证与桌面端规划
- [x] **M5**：EXIF/ICC 无损二进制回写（`Orientation=1`、GPS 隐私抹除）、Display P3 广色域、中英双字体栈、逐张样式记忆与 ZIP 拖入导入
- [x] **M6**：7 大画廊级装裱引擎、20 款精选预设、`palette-gradient`、确定性胶片颗粒、MMCQ 色卡编辑器与渐进锐化
- [x] **M7**：懒加载 Ultra HDR Gain Map 保留、零 WASM RAW 预览与 HEIC 导入、九宫格 ZIP 切图与离线 274 城 GPS `{Location}` 地名
- [x] **M8**：构建分包优化（`609 kB → 310 kB`）、新增 6 大品牌矢量徽标（**22 品牌 / 44 SVGs**）与画廊级双主题 GitHub 主页重构（[M8–M10 看板](./docs/tickets/M8-M10.md)）
- [x] **M9**：**Web v3.0 创意工作室**——自由拖拽画布（磁吸参考线与 4 类图层）、3D LUT `.cube` 调色（6 款内置胶片风格与 IndexedDB 导入）、传统中文印章落款、预设分享短链 / 二维码、剪贴板粘贴 / 复制成片、40 步撤销重做与 `tinykeys` 快捷键体系（[M8–M10 看板](./docs/tickets/M8-M10.md)）
- [x] **M10（Phase 2）**：**Tauri v2 原生桌面端（`v3.0.0-beta.1`）**——零 UI 重复复用 `apps/web/dist`，支持监听目录自动装裱、原生系统字体、原子安全导出与跨平台 Actions 发布流水线（[M8–M10 看板](./docs/tickets/M8-M10.md)）

---

## 致谢与开源许可

水印版式理念与暗房装裱美学致敬开源项目 [ggchivalrous/yiyin (壹印)](https://github.com/ggchivalrous/yiyin)。SilverFix 基于净室（Clean-Room）独立 TypeScript 与 Canvas2D 架构从零实现，以 **[MIT 协议](./LICENSE)** 开源发布 © 2026 fabioLiang。

---

<div align="center">

### 支持 SilverFix ⭐

如果 **SilverFix** 让你的摄影作品装裱与分享更顺手，欢迎在 GitHub 右上角点一颗 **⭐ Star / 收藏** 支持持续迭代！

[![GitHub Stars](https://img.shields.io/github/stars/fabioLiang/silverfix?style=social)](https://github.com/fabioLiang/silverfix)

</div>
