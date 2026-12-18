# SilverFix

[English](./README.md) | **简体中文**

> **SilverFix · 在线摄影水印工具（Darkroom Photo Watermark Studio）**  
> **在线体验地址（GitHub Pages）**：<https://fabioliang.github.io/silverfix/>

开源（**MIT**）、**100% 纯前端本地运行** 的摄影 EXIF 装裱水印工作台。照片 EXIF 解析、背景高斯柔化、字体排版与高清无损成片合成全部在浏览器本地完成——零服务器上传、实时预览所见即所得、单次渲染零二次压缩画质损失。

---

## 最近更新

### v2.0（最新）
- **更新日期**：`2026-12-18`
- **更新内容**：
  - **7 大装裱引擎与 20 款分类预设**（经典、色卡、画廊、毛玻璃、极简）：新增支持交互式 MMCQ 色块自定义的 Palette Bar、Color Walk、35mm 胶片 / 拍立得 / 极细展陈框、Liquid Glass 与角标极简。
  - **画质与色彩管线升级**：无损二进制 EXIF 与 ICC 色彩配置回写（JPEG / PNG / WebP），强制重置 `Orientation=1` 且默认抹除 GPS 隐私；支持 Display P3 广色域、Ultra HDR Gain Map 保留、渐进式降采样锐化与确定性胶片颗粒。
  - **专业格式导入与社媒导出**：支持 ZIP 压缩包直接拖入、零 WASM 相机 RAW 快速预览（`.CR3` / `.NEF` / `.ARW` / `.RAF` / `.DNG` 等）与原生 HEIC 解码、离线 274 城 GPS `{Location}` 地名解析，以及 3×3 社媒九宫格切图与 ZIP 打包导出。
  - **排版与暗房操作体验**：中英双字体栈搭配、单张照片独立样式覆写与 **「同步至全部（Sync to All）」**、滑块双击一键复位，以及 88 项核心单元测试全通过。

### v1.0（首个版本 · M1–M4）
- **更新日期**：`2026-12-15`
- **更新内容**：
  - **100% 纯前端暗房工作台**：零上传浏览器本地管线，支持单次无损 Canvas2D 合片与三轮可分离 BoxBlur 柔化。
  - **双经典引擎与 6 款内置预设**：居中柔化相框与经典分栏底栏（徕卡/小米风格），内置 16+ 相机品牌 32 枚矢量 SVG 徽标、15 项 EXIF 规范化解析与内联实时编辑器。
  - **自定义资产与批量工作流**：可视化水印模板与自定义字段编辑器、IndexedDB 本地持久化（自定义字体/徽标/预设）、多 Worker 并发批量 ZIP / File System Access 本地目录导出、中英双语界面与移动端 PWA。

---

## 核心特性与 v2.0 功能矩阵

- **100% 本地隐私处理**：基于 `OffscreenCanvas` / `Canvas2D`、`exifr`、Web Worker 与 IndexedDB 构建，原始摄影作品永不离开用户设备。
- **单次无损合片、EXIF/ICC 与 Ultra HDR 保留**：
  - 直接读取原图解码像素，结合渐进式多步降采样与适度锐化（Unsharp Mask）进行合片，仅在最终导出（`JPEG` / `PNG` / `WebP`）时单次编码，杜绝中间图压缩劣化。
  - 纯 TypeScript MIT 实现的无损 JPEG `APP1`（EXIF 回写、强制 `Orientation=1` 防双旋与可选 GPS 隐私抹除）、`APP2`（ICC 色彩配置）、Display P3 广色域画布管线与按需懒加载 Ultra HDR Gain Map 保留。
- **7 大画廊级装裱引擎与 20 款精选预设**：
  - 完整覆盖 `Centered`（居中相框，支持画幅锁定/互换与竖转横）、`Split-Bar`（徕卡/小米经典底栏）、`Palette Bar`（MMCQ 主色色卡）、`Color Walk`、`Film / Polaroid / Gallery Hairline`（胶片/拍立得/极细展陈框）、`Liquid Glass` 与 `Corner Minimal`（角标极简）。
  - 支持三轮 O(W×H) 自适应柔化、ITU-R BT.709 纯色相纸对比度自动适配（16+ 品牌 32 枚矢量 SVG 徽标）、`palette-gradient` 渐变背景与确定性胶片颗粒。
- **专业暗房工作台与排版控制**：
  - 暗房三栏工作室（18% 校准灰暗色 / 博物馆无漂白相纸浅色）、缩放平移与可拖拽「前后对比」帘幕、中英双字体栈、自定义 `.ttf/.otf/.woff2` 字体上传，以及通过 Schema 校验的 `.silverfix.json`（`schemaVersion: 1 | 2`）预设分享。
  - 可视化多行模板与自定义字段编辑器、交互式 MMCQ 色卡编辑器、单张照片独立样式覆写与 **「同步至全部（Sync to All）」**、单图内联 EXIF/徽标覆写及滑块双击一键复位。
- **多格式秒开导入、离线 GPS 与社媒切图导出**：
  - 支持 JPEG / PNG / WebP、PKZIP 压缩包拖入导入、零 WASM 相机 RAW 内嵌预览直读（`CR2` / `NEF` / `ARW` / `DNG` / `RAF` / `ORF`）与原生 HEIC 导入。
  - 按需懒加载离线 274 城 GPS `{Location}` 地名解析、零依赖纯 TS PKZIP 并发批量打包与 File System Access 本地目录直写、社交媒体九宫格 / 多拼图 ZIP 切图导出，以及一键 `中文 / EN` 切换、`<1024px` 移动端抽屉与离线 PWA。

---

## 文档与工程规范

- **产品与技术架构文档**：[ARCHITECTURE.md](./ARCHITECTURE.md)
- **视觉体系与设计令牌（Design Tokens）**：[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) *(所有色彩、边框与字体变量集中隔离于 [apps/web/src/styles/theme.css](./apps/web/src/styles/theme.css)，后续无需改动业务逻辑即可整体换肤或替换字体。)*
- **Multi-Agent 工程协作指南**：[AGENTS.md](./AGENTS.md)
- **M1–M4 里程碑任务看板**：[docs/tickets/M1-M4.md](./docs/tickets/M1-M4.md)
- **v2.0 架构路线图与任务看板（M5–M7）**：[docs/v2-roadmap.md](./docs/v2-roadmap.md) · [docs/tickets/M5-M7.md](./docs/tickets/M5-M7.md)
- **Phase 2 桌面客户端规划**：[apps/desktop/README.md](./apps/desktop/README.md)

## Monorepo 目录结构

```text
silverfix/
├── .github/workflows/       # GitHub CI 检查与 Pages 自动部署
├── docs/tickets/            # M1–M7 开发里程碑与验收追踪板
├── packages/
│   └── core/                # @silverfix/core — 与框架解耦的纯 TS 渲染与 EXIF 内核
│       ├── src/types/       # 共享不可变契约与预设 Schema 定义（v1 | v2）
│       ├── src/exif/        # exifr 解析、无损 EXIF/ICC/Ultra HDR 回写、RAW 预览与离线 274 城 GPS
│       ├── src/blur/        # 三轮 BoxBlur、MMCQ 主色提取与 BT.709 对比度算法
│       ├── src/layout/      # 7 套排版几何引擎、九宫格切图与 Canvas 显存安全熔断护栏
│       ├── src/render/      # 画廊/分栏/富文本渲染、Display P3、渐进降采样与单次合片器
│       ├── src/presets/     # 20 套内置预设与 JSON 校验器
│       └── tests/           # Vitest 单元测试套件（88 项核心测试全通过）
├── apps/
│   ├── web/                 # @silverfix/web — React 19 + Vite 暗房工作台 + Worker + PWA
│   └── desktop/             # [Phase 2] 基于 Tauri v2 的轻量级原生桌面端规划
├── DESIGN_SYSTEM.md
├── ARCHITECTURE.md
├── AGENTS.md
├── README.md
└── README.zh-CN.md
```

## 本地开发指南

```bash
# 安装工作区依赖
pnpm install

# 全工作区 TypeScript 严格检查
pnpm -r typecheck

# 运行核心引擎与 EXIF 单元测试
pnpm --filter @silverfix/core test

# 启动本地暗房工作台开发服务器
pnpm --filter @silverfix/web dev

# 生产构建（根路径与 /silverfix/ 子路径）
pnpm --filter @silverfix/web build
VITE_BASE_PATH=/silverfix/ pnpm --filter @silverfix/web build
```

## 开发路线图

- [x] **M1**：Monorepo 架构初始化、`@silverfix/core` 渲染内核、品牌去重规则与 32 枚高清矢量品牌徽标
- [x] **M2**：暗房三栏工作室 UI（深/浅双色主题）、`OffscreenCanvas` 实时预览 Worker、前后对比帘幕、单图 EXIF 在线编辑与导出
- [x] **M3**：可视化多行模板与自定义字段编辑器、IndexedDB 字体/Logo/预设库、`.silverfix.json` 导入导出、并发批量 ZIP/文件夹导出、中英双语、移动端响应式与 PWA 离线支持
- [x] **M4**：全链路回归测试、中英双语文档、`/silverfix/` 子路径实机验证与桌面端路线规划
- [x] **M5**：EXIF/ICC 无损二进制回写（强制 `Orientation=1` 重置 + GPS 隐私抹除）、Display P3 广色域、中英双字体栈、逐张样式记忆与「同步至全部」、滑块双击重置与 ZIP 拖入导入（[v2.0 路线图](./docs/v2-roadmap.md) · [工单看板](./docs/tickets/M5-M7.md)）
- [x] **M6**：7 大画廊级装裱引擎（`Palette Bar`、`Color Walk`、`Film / Polaroid / Gallery Hairline`、`Liquid Glass`、`Corner Minimal`）、20 款精选预设、`palette-gradient` 与确定性胶片颗粒、交互式 MMCQ 色卡编辑器及渐进降采样锐化
- [x] **M7**：懒加载纯 TS MIT Ultra HDR Gain Map 保留、零 WASM RAW 内嵌预览直读与原生 HEIC 导入、社交媒体九宫格/多拼图 ZIP 切图与懒加载离线 274 城 GPS `{Location}` 地名解析
- [ ] **Phase 2**：基于 Tauri v2 复用 `apps/web` 构建产物推出轻量原生桌面版（支持系统目录监听、Display P3/ICC 色彩配置保留与 RAW/DNG 原始文件 EXIF 直读）

## 致谢与合规声明

水印版式理念与参数美学致敬开源项目 [ggchivalrous/yiyin (壹印)](https://github.com/ggchivalrous/yiyin)。SilverFix 基于净室（Clean-Room）独立 TypeScript 与 Canvas2D 架构从零编写，以 **MIT** 协议开源发布。

## 开源许可

[MIT](./LICENSE) © 2026 fabioLiang

---

## 支持项目 ⭐

如果 **SilverFix** 或这个在线摄影水印工具对你有帮助，欢迎在 GitHub 右上角点一个 **⭐ Star / 收藏** 支持一下！你的每一颗 Star 都是持续迭代与维护的最大动力。

[![GitHub Stars](https://img.shields.io/github/stars/fabioLiang/silverfix?style=social)](https://github.com/fabioLiang/silverfix)
