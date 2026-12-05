/**
 * LuminaMD — Modern Tech-Doc Markdown Rendering Engine
 * Public Entry Point
 */

import { parseMarkdown } from './core/parser.js';
import { StreamRenderer, healIncompleteMarkdown, splitTopLevelBlocks } from './core/streaming.js';
import { bindContainerInteractions, syncTabIndicators, openLightbox, closeLightbox } from './core/interactions.js';
import { hydrateMath, hydrateMermaid, registerKaTeX, registerMermaid, clearMermaidCache } from './core/plugins.js';
import { extractHeadings, buildTocTree, mountToc } from './core/toc.js';
import { highlightCodeBlock, highlightInlineCode, getLanguageLabel } from './core/highlighter.js';
import { exportToHtml, exportToPdf, exportToImage } from './core/exporter.js';

export class LuminaMD {
  constructor(options = {}) {
    this.options = {
      theme: 'light',
      cjkSpacing: true,
      taskProgress: true,
      headingAnchors: true,
      autoCollapseLines: 22,
      allowSafeHtml: true,
      externalLinkTarget: '_blank',
      interactiveCheckboxes: true,
      highlight: null,
      katex: { autoLoad: true },
      mermaid: { autoLoad: true },
      ...options,
    };

    if (options.katexInstance) registerKaTeX(options.katexInstance);
    if (options.mermaidInstance) registerMermaid(options.mermaidInstance);
  }

  /**
   * Inject a bundled KaTeX instance (optional; auto-loads lazily from CDN otherwise).
   */
  useKaTeX(katex) {
    registerKaTeX(katex);
    return this;
  }

  /**
   * Inject a bundled Mermaid instance (optional; auto-loads lazily from CDN otherwise).
   */
  useMermaid(mermaid) {
    registerMermaid(mermaid);
    return this;
  }

  /**
   * Get active theme ('light' | 'dark').
   */
  getTheme() {
    return this.options.theme;
  }

  /**
   * Switch theme ('light' | 'dark') and re-sync Mermaid diagrams smoothly.
   */
  async setTheme(theme, container = null) {
    const next = theme === 'dark' ? 'dark' : 'light';
    this.options.theme = next;
    if (container) {
      container.setAttribute('data-lmd-theme', next);
      await hydrateMermaid(container, { ...this.options, theme: next });
    }
    return next;
  }

  /**
   * Pure synchronous Markdown -> HTML render (SSR-friendly).
   * Returns `{ html, headings, footnotes }`.
   */
  render(markdown = '') {
    return parseMarkdown(markdown, this.options);
  }

  /**
   * Hydrate interactive visuals inside a newly rendered block or container.
   */
  hydrateBlock(el) {
    if (!el) return;
    requestAnimationFrame(() => syncTabIndicators(el));
  }

  /**
   * Render Markdown into a live DOM container, bind all interactive micro-interactions,
   * and lazily hydrate KaTeX math & Mermaid diagrams.
   */
  async mount(container, markdown = '') {
    if (!container) throw new Error('[LuminaMD] mount() requires a valid DOM container');

    container.classList.add('lumina-md');
    if (!container.closest('[data-lmd-theme]')) {
      container.setAttribute('data-lmd-theme', this.options.theme);
    }

    const result = this.render(markdown);
    container.innerHTML = result.html;

    const cleanup = bindContainerInteractions(container, {
      interactiveCheckboxes: this.options.interactiveCheckboxes,
    });

    this.hydrateBlock(container);

    // Fire rich-media hydration in parallel
    await Promise.all([
      hydrateMath(container, this.options),
      hydrateMermaid(container, { ...this.options, theme: this.options.theme }),
    ]);

    return {
      ...result,
      destroy: cleanup,
    };
  }

  /**
   * Create a zero-flicker AI streaming renderer bound to a container.
   */
  createStream(container, streamOptions = {}) {
    if (!container) throw new Error('[LuminaMD] createStream() requires a valid DOM container');

    container.classList.add('lumina-md');
    if (!container.closest('[data-lmd-theme]')) {
      container.setAttribute('data-lmd-theme', this.options.theme);
    }

    bindContainerInteractions(container, {
      interactiveCheckboxes: this.options.interactiveCheckboxes,
    });

    return new StreamRenderer(this, container, streamOptions);
  }

  /**
   * Extract flat & nested Table of Contents data from raw Markdown.
   */
  extractToc(markdown = '') {
    const flat = extractHeadings(markdown);
    return {
      flat,
      tree: buildTocTree(flat),
    };
  }

  /**
   * Mount an interactive ScrollSpy Table of Contents widget.
   */
  mountToc(tocContainer, contentContainer, options = {}) {
    return mountToc(tocContainer, contentContainer, options);
  }

  /**
   * Export container to standalone single-file HTML.
   */
  exportHtml(container, options = {}) {
    return exportToHtml(container, { theme: this.options.theme, ...options });
  }

  /**
   * Export container to crisp print-ready PDF.
   */
  exportPdf(container, options = {}) {
    return exportToPdf(container, options);
  }

  /**
   * Export container to a crisp 2x Retina PNG long image.
   */
  exportImage(container, options = {}) {
    return exportToImage(container, { theme: this.options.theme, ...options });
  }
}

export {
  parseMarkdown,
  StreamRenderer,
  healIncompleteMarkdown,
  splitTopLevelBlocks,
  extractHeadings,
  buildTocTree,
  mountToc,
  highlightCodeBlock,
  highlightInlineCode,
  getLanguageLabel,
  hydrateMath,
  hydrateMermaid,
  registerKaTeX,
  registerMermaid,
  clearMermaidCache,
  bindContainerInteractions,
  syncTabIndicators,
  openLightbox,
  closeLightbox,
  exportToHtml,
  exportToPdf,
  exportToImage,
};

export default LuminaMD;
