/**
 * LuminaMD Table of Contents (TOC) Extractor & Interactive ScrollSpy Controller
 */

import { createSlugger, escapeAttr, escapeHtml, normalizeNewlines, stripHtml } from './utils.js';

/**
 * Extract flat heading list from Markdown source (ignoring fenced code blocks).
 */
export function extractHeadings(markdown = '') {
  const lines = normalizeNewlines(markdown).split('\n');
  const slugify = createSlugger();
  const headings = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const fm = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
    if (fm) {
      if (!inFence) {
        inFence = true;
        fenceChar = fm[1][0];
        fenceLen = fm[1].length;
      } else if (fm[1][0] === fenceChar && fm[1].length >= fenceLen) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;

    const m = line.match(/^[ \t]{0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#*)?[ \t]*$/);
    if (!m) continue;

    const level = m[1].length;
    let text = m[2].trim();
    let explicitId = '';
    const idMatch = text.match(/\s+\{#([a-zA-Z0-9_-]+)\}\s*$/);
    if (idMatch) {
      explicitId = idMatch[1];
      text = text.slice(0, idMatch.index).trim();
    }
    const cleanText = stripHtml(
      text
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/==([^=]+)==/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/::badge\[([^\]]+)\](?:\{[^}]*\})?/g, '$1')
    );
    const id = explicitId || slugify(cleanText);
    headings.push({ id, text: cleanText, level });
  }
  return headings;
}

/**
 * Build a nested tree structure from flat headings.
 */
export function buildTocTree(headings = []) {
  const root = [];
  const stack = [];
  for (const h of headings) {
    const node = { ...h, children: [] };
    while (stack.length && stack[stack.length - 1].level >= node.level) {
      stack.pop();
    }
    if (stack.length === 0) {
      root.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
  }
  return root;
}

/**
 * Mount an interactive ScrollSpy TOC inside `tocContainer` tracking headings inside `contentContainer`.
 * Returns a cleanup / update controller `{ update(headings), destroy() }`.
 */
export function mountToc(tocContainer, contentContainer, options = {}) {
  if (!tocContainer || !contentContainer) {
    return { update() {}, destroy() {} };
  }

  const scrollContainer = options.scrollContainer || window;
  const maxDepth = options.maxDepth || 3;
  const minDepth = options.minDepth || 1;
  const title = options.title ?? '本页目录';

  let currentHeadings = [];
  let activeId = '';
  let rafId = 0;

  function render(headings) {
    currentHeadings = (headings || []).filter((h) => h.level >= minDepth && h.level <= maxDepth);
    if (!currentHeadings.length) {
      tocContainer.innerHTML = `<div class="lmd-toc-empty">暂无目录大纲</div>`;
      return;
    }

    const baseLevel = Math.min(...currentHeadings.map((h) => h.level));
    const itemsHtml = currentHeadings
      .map((h) => {
        const depth = Math.max(0, h.level - baseLevel);
        return `<li class="lmd-toc-item" data-depth="${depth}">
          <a class="lmd-toc-link" href="#${escapeAttr(h.id)}" data-toc-id="${escapeAttr(h.id)}">${escapeHtml(h.text)}</a>
        </li>`;
      })
      .join('');

    tocContainer.innerHTML = `<nav class="lmd-toc" aria-label="文档目录">
      ${title ? `<div class="lmd-toc-title">${escapeHtml(title)}</div>` : ''}
      <div class="lmd-toc-list-wrap">
        <div class="lmd-toc-indicator" aria-hidden="true"></div>
        <ul class="lmd-toc-list">${itemsHtml}</ul>
      </div>
    </nav>`;

    syncActive();
  }

  function setActive(id) {
    if (!id || id === activeId) return;
    activeId = id;
    const links = tocContainer.querySelectorAll('.lmd-toc-link');
    let activeEl = null;
    for (const link of links) {
      const match = link.getAttribute('data-toc-id') === id;
      link.classList.toggle('is-active', match);
      if (match) activeEl = link;
    }

    const indicator = tocContainer.querySelector('.lmd-toc-indicator');
    if (indicator && activeEl) {
      indicator.style.opacity = '1';
      indicator.style.transform = `translateY(${activeEl.offsetTop}px)`;
      indicator.style.height = `${activeEl.offsetHeight}px`;
    }
  }

  function syncActive() {
    if (!currentHeadings.length) return;
    const isWin = scrollContainer === window;
    const containerTop = isWin ? 0 : scrollContainer.getBoundingClientRect().top;
    const threshold = containerTop + 120;

    let candidate = currentHeadings[0]?.id || '';
    for (const h of currentHeadings) {
      const el = contentContainer.querySelector(`[id="${CSS.escape(h.id)}"]`);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.top <= threshold) {
        candidate = h.id;
      } else {
        break;
      }
    }
    setActive(candidate);
  }

  function onScroll() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      syncActive();
    });
  }

  function onClick(e) {
    const link = e.target.closest('.lmd-toc-link');
    if (!link) return;
    e.preventDefault();
    const id = link.getAttribute('data-toc-id');
    const target = contentContainer.querySelector(`[id="${CSS.escape(id)}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActive(id);
    }
  }

  scrollContainer.addEventListener('scroll', onScroll, { passive: true });
  tocContainer.addEventListener('click', onClick);

  return {
    update(headings) {
      render(headings);
    },
    refresh: syncActive,
    destroy() {
      scrollContainer.removeEventListener('scroll', onScroll);
      tocContainer.removeEventListener('click', onClick);
      if (rafId) cancelAnimationFrame(rafId);
    },
  };
}
