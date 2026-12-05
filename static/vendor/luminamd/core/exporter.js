/**
 * LuminaMD High-Quality Export Module
 * - Standalone single-file HTML export (with embedded theme tokens & typography CSS)
 * - Publication-grade Print / PDF export via isolated print iframe
 * - Crisp 2x Retina PNG long-image export with Craft/Linear presentation framing
 */

import { escapeHtml } from './utils.js';

const KATEX_CSS_CDN = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';

/**
 * Recursively collect accessible CSS rules from document stylesheets (including @import rules).
 */
function collectSheetRules(sheet, out) {
  let rules;
  try {
    rules = sheet.cssRules;
  } catch {
    return;
  }
  if (!rules) return;
  for (const rule of rules) {
    if (rule.type === CSSRule.IMPORT_RULE && rule.styleSheet) {
      collectSheetRules(rule.styleSheet, out);
    } else {
      out.push(rule.cssText);
    }
  }
}

function escapeStyleTagContent(css = '') {
  return String(css).replace(/<\/style/gi, '<\\/style');
}

function collectLuminaCss({ includeKatex = false } = {}) {
  const chunks = [];
  if (typeof document === 'undefined') return '';
  for (const sheet of Array.from(document.styleSheets)) {
    const href = sheet.href || '';
    const isLmd =
      href.includes('lumina-md') ||
      href.includes('tokens') ||
      (includeKatex && href.includes('katex')) ||
      (!href && sheet.ownerNode?.tagName === 'STYLE');
    if (isLmd) {
      collectSheetRules(sheet, chunks);
    }
  }
  return escapeStyleTagContent(chunks.join('\n'));
}

async function fetchKatexCssFallback() {
  try {
    const res = await fetch(KATEX_CSS_CDN, { mode: 'cors' });
    if (!res.ok) return '';
    const raw = await res.text();
    // Strip @font-face rules referencing external relative woff2 files that SVG foreignObject blocks
    return escapeStyleTagContent(raw.replace(/@font-face\s*\{[^}]*\}/g, ''));
  } catch {
    return '';
  }
}

/**
 * Prepare a clean cloned HTML snapshot of the rendered container for export.
 */
function cloneForExport(container, { stripControls = true, expandAll = true } = {}) {
  const clone = container.cloneNode(true);

  // Remove streaming cursor & interactive chrome buttons
  clone.classList.remove('is-lmd-streaming');
  clone.querySelectorAll('.is-active-tail').forEach((el) => el.classList.remove('is-active-tail'));

  if (stripControls) {
    clone
      .querySelectorAll('.lmd-code-actions, .lmd-heading-anchor, .lmd-math-copy, .lmd-code-expand-overlay')
      .forEach((el) => el.remove());
  }

  if (expandAll) {
    clone.querySelectorAll('.lmd-code-block.is-collapsed').forEach((el) => el.classList.remove('is-collapsed'));
    clone.querySelectorAll('.lmd-details').forEach((el) => el.classList.add('is-open'));
  }

  // Ensure Mermaid blocks show rendered diagram stage, not hidden source
  clone.querySelectorAll('.lmd-mermaid-source').forEach((el) => el.remove());
  clone.querySelectorAll('.lmd-mermaid-stage').forEach((el) => {
    el.hidden = false;
  });

  return clone;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Export rendered Markdown container as a standalone, self-contained HTML file.
 */
export function exportToHtml(container, options = {}) {
  if (!container) throw new Error('[LuminaMD] exportToHtml requires a valid DOM container');

  const {
    title = 'LuminaMD Document',
    theme = container.closest('[data-lmd-theme]')?.getAttribute('data-lmd-theme') || 'light',
    filename = 'document.html',
    download = true,
    maxWidth = 820,
    stripControls = true,
    expandAll = false,
    extraHeadCss = '',
  } = options;

  const safeTheme = theme === 'dark' ? 'dark' : 'light';
  const safeMaxWidth = Number.isFinite(Number(maxWidth)) && Number(maxWidth) > 200 ? Number(maxWidth) : 820;

  const clone = cloneForExport(container, { stripControls, expandAll });
  const hasMath = Boolean(clone.querySelector('.katex, .lmd-math'));
  const css = collectLuminaCss();
  const safeExtraCss = extraHeadCss ? escapeStyleTagContent(extraHeadCss) : '';

  const htmlDoc = `<!DOCTYPE html>
<html lang="zh-CN" data-lmd-theme="${safeTheme}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  ${hasMath ? `<link rel="stylesheet" href="${KATEX_CSS_CDN}" />` : ''}
  <style>
${css}
    html, body {
      margin: 0;
      padding: 0;
      background: var(--lmd-bg);
      color: var(--lmd-ink);
      min-height: 100vh;
    }
    .lmd-export-page {
      max-width: ${safeMaxWidth}px;
      margin: 0 auto;
      padding: 56px 32px 84px;
    }
    @media (max-width: 640px) {
      .lmd-export-page { padding: 32px 18px 56px; }
    }
${safeExtraCss}
  </style>
</head>
<body>
  <main class="lmd-export-page">
    <article class="lumina-md">${clone.innerHTML}</article>
  </main>
</body>
</html>`;

  if (download) {
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    triggerDownload(blob, filename);
  }
  return htmlDoc;
}

/**
 * Export rendered Markdown container as a crisp print-ready PDF using an isolated print iframe.
 */
export function exportToPdf(container, options = {}) {
  if (!container) throw new Error('[LuminaMD] exportToPdf requires a valid DOM container');

  const { title = 'LuminaMD Document' } = options;
  const finalHtml = exportToHtml(container, {
    title,
    theme: 'light', // Print-optimal crisp daylight ink
    download: false,
    stripControls: true,
    expandAll: true,
    maxWidth: 760,
    extraHeadCss: `
    @page { size: A4; margin: 16mm 14mm; }
    .lmd-export-page { padding: 0 !important; max-width: 100% !important; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    `,
  });

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(finalHtml);
  doc.close();

  const runPrint = () => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } finally {
      setTimeout(() => iframe.remove(), 1500);
    }
  };

  if (iframe.contentWindow.document.readyState === 'complete') {
    setTimeout(runPrint, 350);
  } else {
    iframe.onload = () => setTimeout(runPrint, 350);
  }
}

/**
 * Inline image elements inside a clone into data URLs where possible to keep SVG foreignObject taint-free.
 */
async function inlineCloneImages(root) {
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src');
      if (!src || src.startsWith('data:')) return;
      try {
        const res = await fetch(src, { mode: 'cors' });
        if (!res.ok) return;
        const blob = await res.blob();
        const dataUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result);
          reader.readAsDataURL(blob);
        });
        if (typeof dataUrl === 'string') {
          img.setAttribute('src', dataUrl);
        }
      } catch {
        // Keep original src if CORS blocks fetch
      }
    })
  );
}

/**
 * Export rendered Markdown container as a crisp 2x Retina PNG long image with Craft/Linear card framing.
 */
export async function exportToImage(container, options = {}) {
  if (!container) throw new Error('[LuminaMD] exportToImage requires a valid DOM container');

  const {
    title = 'LuminaMD',
    theme = container.closest('[data-lmd-theme]')?.getAttribute('data-lmd-theme') || 'light',
    filename = 'luminamd-card.png',
    download = true,
    width = 860,
    padding = 48,
    framed = true,
    scale = 2,
    watermark = 'Rendered by LuminaMD',
  } = options;

  const clone = cloneForExport(container, { stripControls: true, expandAll: true });
  await inlineCloneImages(clone);

  // Measure actual height inside an offscreen host matching target width
  const innerCardWidth = framed ? width - padding * 2 : width;
  const contentWidth = innerCardWidth - 72;

  const measurer = document.createElement('div');
  measurer.setAttribute('data-lmd-theme', theme);
  measurer.style.cssText = `
    position: fixed; left: -99999px; top: 0; width: ${contentWidth}px;
    visibility: hidden; pointer-events: none;
  `;
  const measurerArticle = document.createElement('div');
  measurerArticle.className = 'lumina-md';
  measurerArticle.innerHTML = clone.innerHTML;
  measurer.appendChild(measurerArticle);
  document.body.appendChild(measurer);

  const measuredContentHeight = Math.ceil(measurerArticle.scrollHeight);
  measurer.remove();

  const chromeHeaderH = framed ? 46 : 0;
  const chromeFooterH = watermark ? 42 : 0;
  const cardPadY = 72;
  const cardHeight = measuredContentHeight + cardPadY + chromeHeaderH + chromeFooterH;
  const totalHeight = framed ? cardHeight + padding * 2 : cardHeight;

  // Clamp scale cleanly if image is exceptionally tall to stay inside browser Canvas GPU limits
  const maxCanvasPixels = 14000;
  const safeScale = totalHeight * scale > maxCanvasPixels ? Math.max(1, maxCanvasPixels / totalHeight) : scale;

  let css = collectLuminaCss({ includeKatex: true });
  const hasMath = Boolean(clone.querySelector('.katex, .lmd-math'));
  if (hasMath && !css.includes('.katex')) {
    const katexCss = await fetchKatexCssFallback();
    if (katexCss) css += `\n${katexCss}`;
  }
  const safeTheme = theme === 'dark' ? 'dark' : 'light';
  const isDark = safeTheme === 'dark';
  const backdrop = isDark
    ? 'linear-gradient(135deg, #0b0d17 0%, #14192d 48%, #1a1530 100%)'
    : 'linear-gradient(135deg, #eef2ff 0%, #f8fafc 48%, #f1f5f9 100%)';

  const wrapper = document.createElement('div');
  wrapper.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  wrapper.setAttribute('data-lmd-theme', theme);
  wrapper.innerHTML = `
    <style>
      ${css}
      * { box-sizing: border-box; }
      .lmd-shot-canvas {
        width: ${width}px;
        min-height: ${totalHeight}px;
        padding: ${framed ? padding : 0}px;
        background: ${framed ? backdrop : 'var(--lmd-bg)'};
        font-family: var(--lmd-font-sans);
      }
      .lmd-shot-card {
        width: 100%;
        background: var(--lmd-bg);
        border-radius: ${framed ? '18px' : '0'};
        border: ${framed ? '1px solid var(--lmd-border-strong)' : '0'};
        box-shadow: ${framed ? '0 24px 64px rgba(15, 23, 42, 0.16)' : 'none'};
        overflow: hidden;
      }
      .lmd-shot-chrome {
        height: 46px;
        padding: 0 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        background: var(--lmd-surface);
        border-bottom: 1px solid var(--lmd-border);
      }
      .lmd-shot-dots { display: flex; gap: 7px; }
      .lmd-shot-dot { width: 10px; height: 10px; border-radius: 50%; }
      .lmd-shot-title { font-size: 12.5px; font-weight: 600; color: var(--lmd-ink-muted); }
      .lmd-shot-body { padding: 36px; }
      .lmd-shot-footer {
        height: 42px;
        padding: 0 36px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        border-top: 1px solid var(--lmd-border);
        background: var(--lmd-surface);
        font-size: 11.5px;
        color: var(--lmd-ink-faint);
      }
    </style>
    <div class="lmd-shot-canvas">
      <div class="lmd-shot-card">
        ${
          framed
            ? `<div class="lmd-shot-chrome">
                <div class="lmd-shot-dots">
                  <span class="lmd-shot-dot" style="background:#ff5f56"></span>
                  <span class="lmd-shot-dot" style="background:#ffbd2e"></span>
                  <span class="lmd-shot-dot" style="background:#27c93f"></span>
                </div>
                <span class="lmd-shot-title">${escapeHtml(title)}</span>
                <span style="width:44px"></span>
              </div>`
            : ''
        }
        <div class="lmd-shot-body">
          <article class="lumina-md">${clone.innerHTML}</article>
        </div>
        ${
          watermark
            ? `<div class="lmd-shot-footer">
                <span>${escapeHtml(watermark)}</span>
                <span>${new Date().toLocaleDateString('zh-CN')}</span>
              </div>`
            : ''
        }
      </div>
    </div>
  `;

  // Serialize to strict XHTML for SVG <foreignObject>
  const xhtml = new XMLSerializer().serializeToString(wrapper);
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalHeight}" viewBox="0 0 ${width} ${totalHeight}">
    <foreignObject width="100%" height="100%">${xhtml}</foreignObject>
  </svg>`;

  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = (err) => reject(new Error('[LuminaMD] Failed to rasterize SVG foreignObject', { cause: err }));
    image.src = svgDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * safeScale);
  canvas.height = Math.round(totalHeight * safeScale);
  const ctx = canvas.getContext('2d');
  ctx.scale(safeScale, safeScale);
  ctx.drawImage(img, 0, 0, width, totalHeight);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas toBlob failed'))), 'image/png', 1.0);
  });

  if (download) {
    triggerDownload(blob, filename);
  }

  return {
    blob,
    width: canvas.width,
    height: canvas.height,
    scale: safeScale,
  };
}
