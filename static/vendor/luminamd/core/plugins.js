/**
 * LuminaMD Rich Media Plugin Adapters (KaTeX & Mermaid)
 *
 * - Supports explicit dependency injection (`engine.useKaTeX(katex)` / `engine.useMermaid(mermaid)`)
 *   for offline / bundled apps.
 * - Also supports automatic lazy ESM CDN loading when math or Mermaid blocks are detected.
 * - Streaming-safe: never flashes broken errors on incomplete blocks, caches rendered SVGs by hash,
 *   and dynamically syncs Mermaid theme with Light / Dark mode!
 */

import { escapeHtml, hashString } from './utils.js';

const DEFAULT_KATEX_JS = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.mjs';
const DEFAULT_KATEX_CSS = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
const DEFAULT_MERMAID_JS = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';

let katexInstance = null;
let katexLoadPromise = null;
let katexCssInjected = false;

let mermaidInstance = null;
let mermaidLoadPromise = null;
let mermaidCurrentTheme = null;
const mermaidSvgCache = new Map();
let mermaidRenderSeq = 0;
let mermaidRenderQueue = Promise.resolve();

/**
 * Manually inject a KaTeX module instance (e.g. from npm bundle).
 */
export function registerKaTeX(katex) {
  katexInstance = katex?.default || katex;
}

/**
 * Manually inject a Mermaid module instance (e.g. from npm bundle).
 */
export function registerMermaid(mermaid) {
  mermaidInstance = mermaid?.default || mermaid;
}

/**
 * Ensure KaTeX stylesheet is present in document head when auto-loading from CDN.
 */
function ensureKaTeXStylesheet(cssUrl = DEFAULT_KATEX_CSS) {
  if (typeof document === 'undefined' || katexCssInjected) return;
  if (document.querySelector('link[data-lmd-katex], link[href*="katex"]')) {
    katexCssInjected = true;
    return;
  }
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = cssUrl;
  link.setAttribute('data-lmd-katex', 'true');
  document.head.appendChild(link);
  katexCssInjected = true;
}

/**
 * Lazily load KaTeX either from injected instance, window.katex, or ESM CDN.
 */
export async function loadKaTeX(options = {}) {
  if (katexInstance) return katexInstance;
  if (typeof window !== 'undefined' && window.katex) {
    katexInstance = window.katex;
    return katexInstance;
  }
  if (options.autoLoad === false) return null;

  ensureKaTeXStylesheet(options.cssUrl || DEFAULT_KATEX_CSS);

  if (!katexLoadPromise) {
    const jsUrl = options.jsUrl || DEFAULT_KATEX_JS;
    katexLoadPromise = import(/* @vite-ignore */ jsUrl)
      .then((mod) => {
        katexInstance = mod.default || mod;
        return katexInstance;
      })
      .catch((err) => {
        katexLoadPromise = null;
        console.warn('[LuminaMD] KaTeX lazy load failed:', err);
        return null;
      });
  }
  return katexLoadPromise;
}

/**
 * Lazily load Mermaid either from injected instance, window.mermaid, or ESM CDN.
 */
export async function loadMermaid(options = {}) {
  if (mermaidInstance) return mermaidInstance;
  if (typeof window !== 'undefined' && window.mermaid) {
    mermaidInstance = window.mermaid;
    return mermaidInstance;
  }
  if (options.autoLoad === false) return null;

  if (!mermaidLoadPromise) {
    const jsUrl = options.jsUrl || DEFAULT_MERMAID_JS;
    mermaidLoadPromise = import(/* @vite-ignore */ jsUrl)
      .then((mod) => {
        mermaidInstance = mod.default || mod;
        return mermaidInstance;
      })
      .catch((err) => {
        mermaidLoadPromise = null;
        console.warn('[LuminaMD] Mermaid lazy load failed:', err);
        return null;
      });
  }
  return mermaidLoadPromise;
}

/**
 * Configure Mermaid to harmonize with LuminaMD's Stripe/Linear light & dark palettes.
 */
function configureMermaidTheme(mermaid, theme = 'light') {
  const isDark = theme === 'dark';
  if (mermaidCurrentTheme === theme) return;
  mermaidCurrentTheme = theme;

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif",
    themeVariables: isDark
      ? {
          darkMode: true,
          background: '#11141c',
          primaryColor: '#1e2436',
          primaryTextColor: '#e6edf3',
          primaryBorderColor: '#5e6ad2',
          secondaryColor: '#171c28',
          secondaryTextColor: '#cbd5e1',
          secondaryBorderColor: '#334155',
          tertiaryColor: '#131722',
          lineColor: '#7c86ff',
          textColor: '#e6edf3',
          mainBkg: '#1a2030',
          nodeBorder: '#5e6ad2',
          clusterBkg: '#131826',
          clusterBorder: '#2d3748',
          edgeLabelBackground: '#11141c',
          actorBkg: '#1e2436',
          actorBorder: '#6366f1',
          actorTextColor: '#e6edf3',
          signalColor: '#94a3b8',
          signalTextColor: '#e6edf3',
          noteBkgColor: '#1e293b',
          noteTextColor: '#e2e8f0',
          noteBorderColor: '#475569',
        }
      : {
          darkMode: false,
          background: '#ffffff',
          primaryColor: '#eef2ff',
          primaryTextColor: '#0f172a',
          primaryBorderColor: '#635bff',
          secondaryColor: '#f8fafc',
          secondaryTextColor: '#334155',
          secondaryBorderColor: '#cbd5e1',
          tertiaryColor: '#f1f5f9',
          lineColor: '#635bff',
          textColor: '#0f172a',
          mainBkg: '#f8fafc',
          nodeBorder: '#818cf8',
          clusterBkg: '#f8fafc',
          clusterBorder: '#cbd5e1',
          edgeLabelBackground: '#ffffff',
          actorBkg: '#eef2ff',
          actorBorder: '#635bff',
          actorTextColor: '#0f172a',
          signalColor: '#475569',
          signalTextColor: '#0f172a',
          noteBkgColor: '#fffbeb',
          noteTextColor: '#78350f',
          noteBorderColor: '#fcd34d',
        },
    flowchart: {
      curve: 'basis',
      padding: 16,
      htmlLabels: true,
    },
    sequence: {
      actorMargin: 45,
      messageMargin: 35,
      mirrorActors: false,
    },
  });
}

/**
 * Hydrate all KaTeX math placeholders inside a rendered container.
 */
export async function hydrateMath(container, options = {}) {
  if (!container) return;
  const nodes = container.querySelectorAll('.lmd-math[data-math-raw]:not([data-math-rendered="true"])');
  if (!nodes.length) return;

  const katex = await loadKaTeX(options.katex);
  if (!katex) return;

  for (const el of nodes) {
    const isStreaming = el.getAttribute('data-streaming') === 'true';
    const raw = el.getAttribute('data-math-raw') || '';
    const displayMode = el.classList.contains('lmd-math-block');

    if (!raw.trim()) continue;

    try {
      const rendered = katex.renderToString(raw, {
        displayMode,
        throwOnError: isStreaming, // Fail silently to keep clean preview while streaming
        strict: false,
        trust: false,
      });

      const target = displayMode ? el.querySelector('.lmd-math-body') || el : el;
      target.innerHTML = rendered;
      el.setAttribute('data-math-rendered', isStreaming ? 'streaming' : 'true');
      el.classList.remove('is-math-fallback');
    } catch {
      if (isStreaming) {
        // Streaming incomplete LaTeX: show gentle live code without ugly red error
        el.classList.add('is-math-streaming');
      } else {
        el.classList.add('is-math-fallback');
      }
    }
  }
}

/**
 * Hydrate all Mermaid diagram blocks inside a rendered container.
 */
export async function hydrateMermaid(container, options = {}) {
  if (!container) return;
  const theme = options.theme || (container.closest('[data-lmd-theme]')?.getAttribute('data-lmd-theme')) || 'light';
  const blocks = container.querySelectorAll('.lmd-mermaid-block[data-mermaid-raw]');
  if (!blocks.length) return;

  // Filter blocks that aren't streaming and need rendering (either unrendered or theme changed)
  const pending = [];
  for (const el of blocks) {
    if (el.getAttribute('data-streaming') === 'true') continue;
    const renderedTheme = el.getAttribute('data-mermaid-theme');
    const raw = el.getAttribute('data-mermaid-raw') || '';
    const hash = hashString(`${theme}:${raw}`);
    if (el.getAttribute('data-mermaid-hash') === hash && renderedTheme === theme) continue;
    pending.push({ el, raw, hash });
  }
  if (!pending.length) return;

  const mermaid = await loadMermaid(options.mermaid);
  if (!mermaid) return;

  // Serialize theme configuration + render calls across concurrent multi-instance pages
  const runBatch = async () => {
    configureMermaidTheme(mermaid, theme);

    for (const { el, raw, hash } of pending) {
      const stage = el.querySelector('.lmd-mermaid-stage');
      if (!stage) continue;

      // Serve instantaneously from SVG cache when available (zero flicker on theme flip or re-render!)
      if (mermaidSvgCache.has(hash)) {
        stage.innerHTML = mermaidSvgCache.get(hash);
        el.setAttribute('data-mermaid-theme', theme);
        el.setAttribute('data-mermaid-hash', hash);
        el.classList.remove('is-loading', 'is-error');
        continue;
      }

      try {
        const id = `lmd-mmd-${++mermaidRenderSeq}-${hash}`;
        const { svg } = await mermaid.render(id, raw);
        mermaidSvgCache.set(hash, svg);
        stage.innerHTML = svg;
        el.setAttribute('data-mermaid-theme', theme);
        el.setAttribute('data-mermaid-hash', hash);
        el.classList.remove('is-loading', 'is-error');
      } catch (err) {
        el.classList.remove('is-loading');
        el.classList.add('is-error');
        const msg = err?.message || 'Diagram syntax error';
        stage.innerHTML = `<div class="lmd-mermaid-error"><strong>Mermaid 渲染提示</strong><p>${escapeHtml(msg)}</p></div>`;
      }
    }
  };

  mermaidRenderQueue = mermaidRenderQueue.then(runBatch, runBatch);
  return mermaidRenderQueue;
}

export function clearMermaidCache() {
  mermaidSvgCache.clear();
}
