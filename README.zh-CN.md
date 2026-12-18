# SilverFix

[English](./README.md) | **简体中文**

> **SilverFix · 在线摄影水印工具（Darkroom Photo Watermark Studio）**  
> **在线体验地址（GitHub Pages）**：<https://fabioliang.github.io/silverfix/>

开源（**MIT**）、**100% 纯前端本地运行** 的摄影 EXIF 装裱水印工作台。照片 EXIF 解析、背景高斯柔化、字体排版与高清无损成片合成全部在浏览器本地完成——零服务器上传、实时预览所见即所得、单次渲染零二次压缩画质损失。

---

## 核心特性与 v1.0 升级亮点

- **100% 本地隐私处理**：基于 `OffscreenCanvas` / `Canvas2D`、`exifr`、Web Worker 与 IndexedDB 构建，原始摄影作品永不离开用户设备。
- **单次无损合片管线**：直接读取原图解码像素进行背景柔化、阴影圆角与排版绘制，仅在最终导出（`JPEG` / `PNG` / `WebP`）时执行单次编码，彻底避免中间图压缩劣化。
- **三轮 O(W×H) 自适应柔化与 BT.709 相纸对比**：
  - 高速三轮分离式 BoxBlur（预览 `384px` / 导出 `768px`）搭配四级亮度自适应可读性遮罩；
  - 纯色相纸自动计算 ITU-R BT.709 相对亮度，智能切换深浅文字与 16+ 相机品牌（32 枚）精修矢量 SVG 徽标。
- **双引擎装裱排版**：
  - **居中相框（Centered Stack）**：圆角裁切、投影前置防裁切阴影、锁定输出画幅（`1:1`、`4:3`、`3:2`、`16:9`、`4:5`、`9:16` 与一键宽高互换）以及竖图自动转横构图。
  - **经典底部分栏（Classic Split-Bar）**：徕卡 / 小米风格全幅信息底栏，左侧机型与时间戳，右侧矢量品牌 Logo + 竖向分割线 + 等宽参数，支持窄屏竖图防碰撞自动缩放。
- **暗房工作台与六项 v1.0 核心升级**：
  1. **专业暗房三栏工作台**：默认 18% 校准中性灰暗房界面（融合 Direction C+A 接触印相式左侧胶片栏）与博物馆无漂白相纸浅色切换（Direction B），支持缩放平移及可拖拽「前后对比」帘幕。
  2. **6 套精选预设 + JSON 导入导出**：支持将当前设置保存至 IndexedDB 我的预设，并导入/导出通过 Schema 严格校验的 `.silverfix.json` 配置。
  3. **可视化模板与自定义字段编辑器**：支持多行顺序调整、覆盖全部 15 个内置与自定义 `{Field}` 变量芯片一键插入、单行/单字段字号字色覆写及自定义 `.ttf/.otf/.woff2` 字体上传。
  4. **单图内联 EXIF 与徽标覆写**：逐图实时修改 15 项拍摄参数，随时更换品牌徽标或上传自定义 Logo 并持久化到浏览器本地。
  5. **并发批量导出（ZIP / 本地目录）**：零外部依赖纯 TypeScript PKZIP 打包器一键导出 ZIP，并在支持浏览器提供 File System Access 本地目录直写（可随时取消）。
  6. **中英双语 & 移动端 PWA**：右上角一键切换 `中文 / EN`，`<1024px` 移动端自动切换底部导航抽屉布局，支持离线访问的 PWA 清单与 Service Worker。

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
├── docs/tickets/            # M1–M4 开发里程碑与验收追踪板
├── packages/
│   └── core/                # @silverfix/core — 与框架解耦的纯 TS 渲染与 EXIF 内核
│       ├── src/types/       # 共享不可变契约与预设 Schema 定义
│       ├── src/exif/        # exifr 解析器、品牌型号清洗与 16 品牌矢量映射
│       ├── src/blur/        # 三轮 BoxBlur、自适应遮罩与对比度算法
│       ├── src/layout/      # 居中/底栏几何计算与 Canvas 显存安全熔断护栏
│       ├── src/render/      # 富文本徽标混排、分栏渲染与单次无损合片器
│       ├── src/presets/     # 6 套内置预设与 JSON 校验器
│       └── tests/           # Vitest 单元测试套件（39 项核心测试全通过）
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
- [ ] **M5**：EXIF/ICC 无损二进制回写（强制 `Orientation=1` 重置）、Display P3 广色域、中英双字体栈、逐张样式记忆、滑块双击重置与 ZIP 拖入导入（[v2.0 路线图](./docs/v2-roadmap.md) · [工单看板](./docs/tickets/M5-M7.md)）
- [ ] **M6**：MMCQ 主色色卡底栏、Color Walk、胶片/拍立得、Liquid Glass 与角标极简引擎（扩展至 18–24 款预设）及渐进降采样锐化
- [ ] **M7**：懒加载 Ultra HDR Gain Map 保留、HEIC/RAW 秒开解码、社交媒体九宫格切图与离线 GPS 地名解析
- [ ] **Phase 2**：基于 Tauri v2 复用 `apps/web` 构建产物推出轻量原生桌面版（支持系统目录监听、Display P3/ICC 色彩配置保留与 RAW/DNG 原始文件 EXIF 直读）

## 致谢与合规声明

水印版式理念与参数美学致敬开源项目 [ggchivalrous/yiyin (壹印)](https://github.com/ggchivalrous/yiyin)。SilverFix 基于净室（Clean-Room）独立 TypeScript 与 Canvas2D 架构从零编写，以 **MIT** 协议开源发布。

## 开源许可

[MIT](./LICENSE) © 2026 fabioLiang
