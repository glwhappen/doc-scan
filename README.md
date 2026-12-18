# Scanly · 文档扫描

简体中文 | [English](README.en.md)

[![在线体验](https://img.shields.io/badge/demo-scan.hsfp.cn-5b6cf9)](https://scan.hsfp.cn) ![React](https://img.shields.io/badge/React-19-149eca) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6) ![Vite](https://img.shields.io/badge/Vite-build-646cff)

> 浏览器里的文档扫描仪：拖入一张照片 → 自动识别纸张四角 → 拖动微调 → 透视矫正 → 导出 PNG / JPG / PDF。
> 所有计算都在你的浏览器里完成，图片不会上传到任何服务器。

**在线使用：[scan.hsfp.cn](https://scan.hsfp.cn)**

![Scanly 编辑界面](docs/screenshots/editor.png)

<img src="docs/screenshots/home.png" width="520" alt="Scanly 首页">

## 功能特性

- **三种导入方式**：拖拽图片、点击选择文件、直接 `Ctrl+V` 粘贴（支持 JPG / PNG / WebP）
- **自动识别纸张四角**：基于桌面亮度的自适应阈值 + 最大亮色连通域定位，并给出置信度；识别失败时回退到整图，并提示手动拖动四角，不假设固定边距
- **可拖动微调**：四个角点可以任意拖动，始终限制在图片范围内；拖动时使用小尺寸预览保持跟手，松手后按原始分辨率重新渲染
- **透视矫正**：解 8 参数线性方程组得到单应性矩阵（Homography），把倾斜拍摄的纸张拉正为矩形
- **三种效果**：原图 / 扫描增强（对比度 ×1.18 并提亮）/ 黑白灰度
- **多格式导出**：PNG、JPG、单页 PDF（根据结果宽高自动选择横版或竖版）
- **隐私优先**：零后端、零上传、零追踪，断网也能用
- **亮色响应式界面**：手机和桌面都能用

## 技术栈

| 用途 | 选型 |
| --- | --- |
| 构建 | Vite |
| 框架 | React + TypeScript |
| 图像处理 | 浏览器原生 Canvas 2D / `ImageData`，手写四角检测与透视变换 |
| 导出 | jsPDF |
| 图标 | lucide-react |
| 样式 | 原生 CSS（`src/styles.css`） |
| 部署 | 静态产物 + systemd + python `http.server` + Nginx Proxy Manager |

## 快速开始

需要 Node.js 18 及以上（开发时使用 Node 24）。

```bash
npm install
npm run dev        # 本地开发，默认 http://localhost:5173
npm run build      # 类型检查 + 构建到 dist/
npm run preview    # 本地预览构建产物
```

> 不需要任何环境变量或后端服务，`dist/` 是纯静态文件。

## 部署

`dist/` 可以直接放到任何静态托管上。线上 [scan.hsfp.cn](https://scan.hsfp.cn) 的做法：

1. `npm run build` 生成 `/data/doc-scan/dist`；
2. systemd 服务 `doc-scan.service` 用 `python3 -m http.server 4790 --bind 172.17.0.1 --directory /data/doc-scan/dist` 提供静态文件；
3. Nginx Proxy Manager 把 `scan.hsfp.cn` 反代到 `172.17.0.1:4790`，复用 `*.hsfp.cn` 通配证书。

```bash
systemctl status doc-scan        # 查看服务状态
journalctl -u doc-scan -f        # 查看访问日志
```

## 项目结构

```
.
├── src/
│   ├── main.tsx          # 全部应用逻辑：四角检测、透视矫正、滤镜、导出、界面
│   ├── styles.css        # 亮色主题与响应式样式
│   └── vite-env.d.ts
├── index.html            # 页面入口（lang="zh-CN"）
├── docs/screenshots/     # README 配图
├── SPEC.md               # 需求说明与验收标准
├── package.json
└── dist/                 # 构建产物（已 gitignore）
```

## 工作原理

1. **载入**：把原图画到离屏 canvas，长边缩到 ≤ 760px 后转灰度；
2. **找纸张掩码**：取图片四周像素的中位数作为桌面亮度，加 22 得到阈值（夹在 176–248 之间），高于阈值的记为亮色；
3. **找四角**：取最大亮色连通域，用 `x+y` 与 `x−y` 的极值点确定左上、右上、右下、左下；若失败则退回梯度边缘候选，并剔除面积过小或过大的框；
4. **置信度**：按面积占比、两组对边长度比、角点离边距离综合评分，过低或贴边则视为不可靠；
5. **透视矫正**：以四角的对边平均长度作为输出尺寸，解 Homography 后对输出画布逐像素反向采样原图；
6. **滤镜与导出**：采样时顺带完成增强/灰度；PNG/JPG 走 canvas `toDataURL`，PDF 用 jsPDF 内嵌 JPEG（质量 0.94）。

## 浏览器支持

需要支持 Canvas 2D、Pointer Events 和 `requestAnimationFrame` 的现代浏览器：Chrome / Edge、Safari、Firefox 近两年版本。

## 路线图（P1）

- 多页扫描与 PDF 合并
- OCR 文字识别与可搜索 PDF
- 自动裁边 / 阴影消除 / 旋转
- 最近文件与批量导出

## 许可证

本仓库暂未附带开源许可证；如需复用代码，请先联系项目维护者。
