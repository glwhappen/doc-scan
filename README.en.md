# Scanly · Document Scanner

[简体中文](README.md) | English

[![Live demo](https://img.shields.io/badge/demo-scan.hsfp.cn-5b6cf9)](https://scan.hsfp.cn) ![React](https://img.shields.io/badge/React-19-149eca) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6) ![Vite](https://img.shields.io/badge/Vite-build-646cff)

> A document scanner that lives in your browser: drop in a photo → detect the four corners of the paper → fine-tune by dragging → perspective-correct → export PNG / JPG / PDF.
> Everything runs locally in your browser — your images are never uploaded anywhere.

**Try it online: [scan.hsfp.cn](https://scan.hsfp.cn)**

![Scanly editor](docs/screenshots/editor.png)

<img src="docs/screenshots/home.png" width="520" alt="Scanly home screen">

## Features

- **Three ways to import**: drag & drop, click to pick a file, or paste with `Ctrl+V` (JPG / PNG / WebP)
- **Automatic corner detection**: adaptive threshold derived from the desk brightness plus largest-bright-connected-component analysis, with a confidence score; if detection fails it falls back to the full image and asks you to drag the corners, without assuming fixed margins
- **Draggable handles**: all four corners can be dragged freely and stay clamped inside the image; dragging uses a small preview to stay responsive, and releasing re-renders at full resolution
- **Perspective correction**: solves the 8-parameter linear system for a homography and warps a tilted photo back into a clean rectangle
- **Three filters**: Original / Scan enhance (contrast ×1.18 and brighten) / Grayscale
- **Export formats**: PNG, JPG, single-page PDF (auto landscape or portrait from the result size)
- **Privacy first**: no backend, no uploads, no tracking — works offline
- **Light, responsive UI**: usable on both phones and desktops

## Tech Stack

| Concern | Choice |
| --- | --- |
| Build | Vite |
| Framework | React + TypeScript |
| Image processing | Native Canvas 2D / `ImageData`, hand-written corner detection and perspective warp |
| Export | jsPDF |
| Icons | lucide-react |
| Styling | Plain CSS (`src/styles.css`) |
| Hosting | Static output + systemd + python `http.server` + Nginx Proxy Manager |

## Getting Started

Requires Node.js 18 or newer (developed on Node 24).

```bash
npm install
npm run dev        # local dev server, default http://localhost:5173
npm run build      # type-check + build into dist/
npm run preview    # preview the production build locally
```

> No environment variables and no backend needed — `dist/` is fully static.

## Deployment

`dist/` can be served by any static host. The live [scan.hsfp.cn](https://scan.hsfp.cn) setup:

1. `npm run build` writes `/data/doc-scan/dist`;
2. the systemd service `doc-scan.service` serves it with `python3 -m http.server 4790 --bind 172.17.0.1 --directory /data/doc-scan/dist`;
3. Nginx Proxy Manager proxies `scan.hsfp.cn` to `172.17.0.1:4790` using the `*.hsfp.cn` wildcard certificate.

```bash
systemctl status doc-scan        # service status
journalctl -u doc-scan -f        # access logs
```

## Project Structure

```
.
├── src/
│   ├── main.tsx          # all app logic: corner detection, warp, filters, export, UI
│   ├── styles.css        # light theme and responsive styles
│   └── vite-env.d.ts
├── index.html            # page entry (lang="zh-CN")
├── docs/screenshots/     # images used by the README
├── SPEC.md               # requirements and acceptance criteria
├── package.json
└── dist/                 # build output (gitignored)
```

## How It Works

1. **Load**: draw the source image onto an offscreen canvas, downscale the longest side to ≤ 760 px and convert to grayscale;
2. **Paper mask**: take the median brightness of the image border as the desk level, add 22 for the threshold (clamped to 176–248), and mark brighter pixels as paper;
3. **Find corners**: take the largest bright connected component and use the extremes of `x+y` and `x−y` for top-left, top-right, bottom-right, bottom-left; if that fails, fall back to gradient-edge candidates and discard boxes that are too small or too large;
4. **Confidence**: combine area ratio, opposite-side length ratios and distance from the image border; too low or touching the edge means "unreliable";
5. **Perspective warp**: the output size is the average length of opposite sides; solve the homography and inverse-sample the source for every output pixel;
6. **Filter & export**: filters are applied while sampling; PNG/JPG via canvas `toDataURL`, PDF via jsPDF with an embedded JPEG (quality 0.94).

## Browser Support

Modern browsers with Canvas 2D, Pointer Events and `requestAnimationFrame`: recent Chrome / Edge, Safari and Firefox.

## Roadmap (P1)

- Multi-page scanning and PDF merging
- OCR with searchable PDF output
- Auto crop / shadow removal / rotation
- Recent files and batch export

## License

This repository does not ship an open-source license yet. Please contact the maintainer before reusing the code.
