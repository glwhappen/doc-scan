import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Download, FileImage, FileText, FolderOpen, ImagePlus, ScanLine, Sparkles, Upload, WandSparkles, X } from 'lucide-react';
import { jsPDF } from 'jspdf';
import './styles.css';

type Point = { x: number; y: number };
type Filter = 'original' | 'enhanced' | 'mono';
type Detection = { points: Point[]; confidence: number };
const labels = ['左上', '右上', '右下', '左下'];

function polygonArea(points: Point[]) {
  return Math.abs(points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0)) / 2;
}

function orderCorners(points: Point[]) {
  const tl = points.reduce((a, p) => p.x + p.y < a.x + a.y ? p : a);
  const br = points.reduce((a, p) => p.x + p.y > a.x + a.y ? p : a);
  const tr = points.reduce((a, p) => p.x - p.y > a.x - a.y ? p : a);
  const bl = points.reduce((a, p) => p.x - p.y < a.x - a.y ? p : a);
  return [tl, tr, br, bl];
}

function detectDocument(source: HTMLImageElement): Detection | null {
  const scale = Math.min(1, 760 / Math.max(source.naturalWidth, source.naturalHeight));
  const width = Math.max(1, Math.round(source.naturalWidth * scale));
  const height = Math.max(1, Math.round(source.naturalHeight * scale));
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); if (!ctx) return null;
  ctx.drawImage(source, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) gray[i] = Math.round(data[p] * .299 + data[p + 1] * .587 + data[p + 2] * .114);

  const border: number[] = [];
  for (let x = 0; x < width; x += 4) { border.push(gray[x], gray[(height - 1) * width + x]); }
  for (let y = 0; y < height; y += 4) { border.push(gray[y * width], gray[y * width + width - 1]); }
  border.sort((a, b) => a - b);
  const borderMedian = border[Math.floor(border.length / 2)];
  const threshold = Math.min(248, Math.max(176, borderMedian + 22));
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) mask[i] = gray[i] >= threshold ? 1 : 0;

  // Find the largest bright connected region. A white sheet on a darker desk is normally one region.
  const visited = new Uint8Array(mask.length);
  let best: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || visited[start]) continue;
    const queue = [start]; visited[start] = 1; const component: number[] = [];
    for (let head = 0; head < queue.length; head++) {
      const index = queue[head]; component.push(index);
      const x = index % width, y = Math.floor(index / width);
      const neighbors = [index - 1, index + 1, index - width, index + width];
      if (x === 0) neighbors[0] = -1; if (x === width - 1) neighbors[1] = -1; if (y === 0) neighbors[2] = -1; if (y === height - 1) neighbors[3] = -1;
      for (const next of neighbors) if (next >= 0 && next < mask.length && mask[next] && !visited[next]) { visited[next] = 1; queue.push(next); }
    }
    if (component.length > best.length) best = component;
  }

  let points: Point[] | null = null;
  const coverage = best.length / mask.length;
  if (best.length > width * height * .025 && coverage < .92) {
    const extrema = [best[0], best[0], best[0], best[0]];
    for (const index of best) {
      const p = { x: index % width, y: Math.floor(index / width) };
      if (p.x + p.y < (extrema[0] % width) + Math.floor(extrema[0] / width)) extrema[0] = index;
      if (p.x - p.y > (extrema[1] % width) - Math.floor(extrema[1] / width)) extrema[1] = index;
      if (p.x + p.y > (extrema[2] % width) + Math.floor(extrema[2] / width)) extrema[2] = index;
      if (p.x - p.y < (extrema[3] % width) - Math.floor(extrema[3] / width)) extrema[3] = index;
    }
    points = orderCorners(extrema.map(index => ({ x: (index % width) / scale, y: Math.floor(index / width) / scale })));
  }

  // Fallback: use strong image edges, but reject candidates that are simply the photo boundary.
  if (!points) {
    const edges: Point[] = [];
    for (let y = 1; y < height - 1; y += 2) for (let x = 1; x < width - 1; x += 2) {
      const gx = gray[y * width + x + 1] - gray[y * width + x - 1];
      const gy = gray[(y + 1) * width + x] - gray[(y - 1) * width + x];
      if (Math.hypot(gx, gy) > 48) edges.push({ x, y });
    }
    if (edges.length > 20) {
      const extrema = [edges[0], edges[0], edges[0], edges[0]];
      for (const p of edges) {
        if (p.x + p.y < extrema[0].x + extrema[0].y) extrema[0] = p;
        if (p.x - p.y > extrema[1].x - extrema[1].y) extrema[1] = p;
        if (p.x + p.y > extrema[2].x + extrema[2].y) extrema[2] = p;
        if (p.x - p.y < extrema[3].x - extrema[3].y) extrema[3] = p;
      }
      const candidate = orderCorners(extrema.map(p => ({ x: p.x / scale, y: p.y / scale })));
      const edgeArea = polygonArea(candidate) / (source.naturalWidth * source.naturalHeight);
      if (edgeArea > .08 && edgeArea < .9) points = candidate;
    }
  }

  if (!points) return null;
  const areaRatio = polygonArea(points) / (source.naturalWidth * source.naturalHeight);
  const lengths = points.map((p, i) => Math.hypot(p.x - points[(i + 1) % 4].x, p.y - points[(i + 1) % 4].y));
  const oppositeRatio = Math.min(lengths[0], lengths[2]) / Math.max(lengths[0], lengths[2]);
  const sideRatio = Math.min(lengths[1], lengths[3]) / Math.max(lengths[1], lengths[3]);
  const inset = Math.min(...points.flatMap(p => [p.x, p.y, source.naturalWidth - p.x, source.naturalHeight - p.y])) / Math.min(source.naturalWidth, source.naturalHeight);
  const confidence = Math.max(0, Math.min(1, areaRatio * 1.25 * oppositeRatio * sideRatio));
  if (areaRatio < .08 || areaRatio > .94 || oppositeRatio < .2 || sideRatio < .2 || inset < .002) return null;
  return { points, confidence };
}

function solveHomography(src: Point[], dst: Point[]) {
  const a: number[][] = [], b: number[] = [];
  src.forEach((p, i) => { const q = dst[i], { x, y } = p, { x: u, y: v } = q;
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  });
  for (let i = 0; i < 8; i++) { let max = i; for (let j = i + 1; j < 8; j++) if (Math.abs(a[j][i]) > Math.abs(a[max][i])) max = j; [a[i], a[max]] = [a[max], a[i]]; [b[i], b[max]] = [b[max], b[i]]; const pivot = a[i][i]; if (Math.abs(pivot) < 1e-9) return null; for (let k = i; k < 8; k++) a[i][k] /= pivot; b[i] /= pivot; for (let j = 0; j < 8; j++) if (j !== i) { const f = a[j][i]; for (let k = i; k < 8; k++) a[j][k] -= f * a[i][k]; b[j] -= f * b[i]; } }
  return [...b, 1];
}

function warp(source: HTMLImageElement, points: Point[], filter: Filter, maxSourceSize?: number) {
  // Preview calls use a small source; exports omit maxSourceSize and retain original pixels.
  const sourceScale = maxSourceSize ? Math.min(1, maxSourceSize / Math.max(source.naturalWidth, source.naturalHeight)) : 1;
  const sourceWidth = Math.max(1, Math.round(source.naturalWidth * sourceScale));
  const sourceHeight = Math.max(1, Math.round(source.naturalHeight * sourceScale));
  const scaledPoints = points.map(p => ({ x: p.x * sourceScale, y: p.y * sourceScale }));
  const top = Math.hypot(scaledPoints[1].x - scaledPoints[0].x, scaledPoints[1].y - scaledPoints[0].y);
  const bottom = Math.hypot(scaledPoints[2].x - scaledPoints[3].x, scaledPoints[2].y - scaledPoints[3].y);
  const left = Math.hypot(scaledPoints[3].x - scaledPoints[0].x, scaledPoints[3].y - scaledPoints[0].y);
  const right = Math.hypot(scaledPoints[2].x - scaledPoints[1].x, scaledPoints[2].y - scaledPoints[1].y);
  const w = Math.max(120, Math.round((top + bottom) / 2));
  const h = Math.max(120, Math.round((left + right) / 2));
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const H = solveHomography([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], scaledPoints);
  if (!H) return canvas;
  const sourceCanvas = document.createElement('canvas'); sourceCanvas.width = sourceWidth; sourceCanvas.height = sourceHeight;
  const sctx = sourceCanvas.getContext('2d', { willReadFrequently: true })!; sctx.drawImage(source, 0, 0, sourceWidth, sourceHeight);
  const sd = sctx.getImageData(0, 0, sourceWidth, sourceHeight), out = ctx.createImageData(w, h), d = sd.data, o = out.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const den = H[6] * x + H[7] * y + 1, sx = (H[0] * x + H[1] * y + H[2]) / den, sy = (H[3] * x + H[4] * y + H[5]) / den;
    const ix = Math.max(0, Math.min(sourceWidth - 1, Math.round(sx))), iy = Math.max(0, Math.min(sourceHeight - 1, Math.round(sy))), si = (iy * sourceWidth + ix) * 4, oi = (y * w + x) * 4;
    let r = d[si], g = d[si + 1], b = d[si + 2];
    if (filter === 'enhanced') { r = Math.max(0, Math.min(255, (r - 128) * 1.18 + 140)); g = Math.max(0, Math.min(255, (g - 128) * 1.18 + 140)); b = Math.max(0, Math.min(255, (b - 128) * 1.18 + 140)); }
    if (filter === 'mono') { const gray = Math.round(.299 * r + .587 * g + .114 * b); r = g = b = gray; }
    o[oi] = r; o[oi + 1] = g; o[oi + 2] = b; o[oi + 3] = 255;
  }
  ctx.putImageData(out, 0, 0); return canvas;
}

function App() {
  const [image, setImage] = useState<HTMLImageElement | null>(null), [fileName, setFileName] = useState(''), [points, setPoints] = useState<Point[]>([]), [active, setActive] = useState<number | null>(null), [filter, setFilter] = useState<Filter>('enhanced'), [result, setResult] = useState<HTMLCanvasElement | null>(null), [dragOver, setDragOver] = useState(false), [message, setMessage] = useState(''), [detected, setDetected] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null); const stageRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<number | null>(null); const pendingPointsRef = useRef<Point[]>([]); const frameRef = useRef<number | null>(null); const objectUrlRef = useRef<string | null>(null);
  const loadFile = useCallback((file?: File) => {
    if (!file || !file.type.startsWith('image/')) { setMessage('请选择 JPG、PNG 或 WebP 图片'); return; }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file), img = new Image(); objectUrlRef.current = url;
    img.onload = () => {
      const detection = detectDocument(img), fallback = [{ x: 0, y: 0 }, { x: img.naturalWidth, y: 0 }, { x: img.naturalWidth, y: img.naturalHeight }, { x: 0, y: img.naturalHeight }];
      const next = detection?.points || fallback;
      pendingPointsRef.current = next;
      setImage(img); setFileName(file.name); setPoints(next); setDetected(Boolean(detection)); setMessage(detection ? `已自动定位纸张四角（置信度 ${Math.round(detection.confidence * 100)}%），可拖动微调` : '未找到可靠的纸张四角，请拖动四个点手动框选；未假设固定边距'); setResult(null);
    }; img.src = url;
  }, []);
  useEffect(() => { const onPaste = (e: ClipboardEvent) => { const f = Array.from(e.clipboardData?.files || []).find(x => x.type.startsWith('image/')); if (f) loadFile(f); }; window.addEventListener('paste', onPaste); return () => window.removeEventListener('paste', onPaste); }, [loadFile]);
  useEffect(() => {
    if (!image || points.length !== 4) return;
    setResult(warp(image, points, filter));
  }, [image, filter]);
  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
  }, []);
  const pointFromEvent = (e: React.PointerEvent) => {
    if (!stageRef.current || !image) return null;
    const rect = stageRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x: x * image.naturalWidth, y: y * image.naturalHeight };
  };
  const movePoint = (e: React.PointerEvent) => {
    const index = activeRef.current; if (index === null || !image) return;
    const point = pointFromEvent(e); if (!point) return;
    pendingPointsRef.current = points.map((q, i) => i === index ? point : q);
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const next = pendingPointsRef.current;
      setPoints(next);
      // A small preview keeps pointer movement responsive; full-resolution warp happens on release.
      setResult(warp(image, next, filter, 720));
    });
  };
  const finishPoint = (e?: React.PointerEvent) => {
    const index = activeRef.current; if (index === null || !image) return;
    if (e && e.currentTarget instanceof Element && e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (frameRef.current !== null) { cancelAnimationFrame(frameRef.current); frameRef.current = null; }
    const next = pendingPointsRef.current.length === 4 ? pendingPointsRef.current : points;
    setPoints(next); setActive(null); activeRef.current = null;
    // Do the expensive original-resolution render once, after the drag has ended.
    setResult(warp(image, next, filter));
  };
  const download = (type: 'png' | 'jpg' | 'pdf') => { if (!result) return; if (type === 'pdf') { const pdf = new jsPDF({ orientation: result.width > result.height ? 'landscape' : 'portrait', unit: 'px', format: [result.width, result.height] }); pdf.addImage(result.toDataURL('image/jpeg', .94), 'JPEG', 0, 0, result.width, result.height); pdf.save('扫描文档.pdf'); } else { const a = document.createElement('a'); a.href = result.toDataURL(type === 'png' ? 'image/png' : 'image/jpeg', .94); a.download = `${fileName.replace(/\.[^.]+$/, '') || '扫描文档'}.${type}`; a.click(); } };
  return <div className="app"><header><div className="brand"><span className="brand-mark"><ScanLine size={22} /></span><span>Scanly</span></div><div className="local"><span className="dot" />纯本地处理 · 图片不会上传</div></header><main><section className="hero"><div><p className="eyebrow">DOCUMENT SCANNER</p><h1>把纸张，变成<br /><em>干净的数字文档。</em></h1><p className="intro">上传一张照片，调整四角，导出清晰扫描件。所有处理都在你的浏览器中完成。</p></div><div className="hero-badge"><Sparkles size={18} /><span>无需安装<br /><strong>即开即用</strong></span></div></section>{!image ? <div className={`dropzone ${dragOver ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={e => { e.preventDefault(); setDragOver(false); loadFile(e.dataTransfer.files[0]); }} onClick={() => inputRef.current?.click()}><input ref={inputRef} type="file" accept="image/*" hidden onChange={e => loadFile(e.target.files?.[0])} /><div className="upload-icon"><Upload size={25} /></div><h2>拖入图片开始扫描</h2><p>或点击选择文件 · 也支持直接粘贴图片</p><button className="primary"><FolderOpen size={17} />选择图片</button><div className="formats">JPG &nbsp;·&nbsp; PNG &nbsp;·&nbsp; WEBP</div></div> : <div className="workspace"><div className="toolbar"><div><span className="file-icon"><FileImage size={17} /></span><strong>{fileName}</strong><span className="muted">已加载</span></div><button className="ghost" onClick={() => { setImage(null); setResult(null); }}><X size={16} />重新选择</button></div><div className="editor-grid"><div className="panel"><div className="panel-head"><div><strong>调整扫描区域</strong><small>拖动四角定位纸张边缘</small></div><span className="step">01 / 02</span></div><div className="canvas-wrap" ref={stageRef} onPointerMove={movePoint} onPointerUp={finishPoint} onPointerCancel={finishPoint}><img src={image.src} alt="原始文档" /><svg className="quad" viewBox={`0 0 ${image.naturalWidth} ${image.naturalHeight}`} preserveAspectRatio="none"><polygon points={points.map(p => `${p.x},${p.y}`).join(' ')} /></svg>{points.map((p, i) => <button key={i} className="handle" aria-label={`拖动${labels[i]}`} style={{ left: `${p.x / image.naturalWidth * 100}%`, top: `${p.y / image.naturalHeight * 100}%` }} onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); activeRef.current = i; pendingPointsRef.current = points; setActive(i); }}><span>{i + 1}</span></button>)}</div><p className={`hint ${detected ? '' : 'warning'}`}><WandSparkles size={14} />{detected ? '已自动识别四角 · 点位已限制在图片范围内' : '自动识别失败 · 请手动拖动四角，不会使用固定比例假设'}</p></div><div className="panel result-panel"><div className="panel-head"><div><strong>扫描预览</strong><small>与识别框及导出结果使用同一透视坐标</small></div><span className="step">02 / 02</span></div><div className="preview-wrap">{result && <img src={result.toDataURL('image/jpeg', .9)} alt="扫描结果" />}</div><div className="filter-list"><span>效果</span>{([['original', '原图'], ['enhanced', '扫描增强'], ['mono', '黑白/灰度']] as [Filter, string][]).map(([v, n]) => <button className={filter === v ? 'selected' : ''} onClick={() => setFilter(v)} key={v}>{n}</button>)}</div></div></div><div className="export-bar"><div><strong>导出扫描件</strong><span>选择格式保存到设备</span></div><div className="export-buttons"><button onClick={() => download('png')}><Download size={16} />PNG</button><button onClick={() => download('jpg')}><Download size={16} />JPG</button><button className="primary" onClick={() => download('pdf')}><FileText size={16} />PDF</button></div></div><p className="status" role="status">{message}</p></div>}<footer><span>Scanly · 浏览器端文档扫描</span><span><ImagePlus size={14} /> 粘贴图片快捷开始</span></footer></main></div>;
}
createRoot(document.getElementById('root')!).render(<App />);
