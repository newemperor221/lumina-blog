/**
 * LuminaMD Interactive DOM Controller
 *
 * Delegated event system (works seamlessly with both full renders AND zero-flicker streaming!):
 * - Code block copy (with check animation), line-wrap toggle, collapse/expand
 * - Interactive Tabs with animated sliding indicator & cross-page group sync
 * - Animated collapsible Details cards
 * - Interactive Task List checkboxes with live progress bar recalculation
 * - Footnote floating glassmorphic hover/click Popovers
 * - Fullscreen Image & Mermaid SVG Lightbox with zoom
 * - Mermaid diagram/source toggle & SVG download
 * - Heading anchor click-to-copy permalink
 */

let activePopover = null;
let popoverHideTimer = 0;
let activeLightbox = null;

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    ta.remove();
  }
  return ok;
}

/**
 * Position the sliding active indicator under the active tab button.
 */
export function syncTabIndicators(root = document) {
  const tabBlocks = root.querySelectorAll('.lmd-tabs');
  for (const tabs of tabBlocks) {
    const activeBtn = tabs.querySelector('.lmd-tab-btn.is-active');
    const indicator = tabs.querySelector('.lmd-tab-indicator');
    if (activeBtn && indicator) {
      indicator.style.width = `${activeBtn.offsetWidth}px`;
      indicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    }
  }
}

function activateTab(tabsEl, index) {
  const buttons = tabsEl.querySelectorAll(':scope > .lmd-tabs-nav > .lmd-tab-btn');
  const panels = tabsEl.querySelectorAll(':scope > .lmd-tabs-panels > .lmd-tab-panel');
  buttons.forEach((btn, i) => {
    const active = i === index;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  panels.forEach((panel, i) => {
    const active = i === index;
    panel.classList.toggle('is-active', active);
    panel.hidden = !active;
  });
  syncTabIndicators(tabsEl.parentElement || document);
}

/**
 * Open fullscreen glassmorphic Lightbox for an Image or Mermaid SVG.
 */
export function openLightbox({ type = 'image', src = '', alt = '', svgHtml = '', theme = 'light' }) {
  closeLightbox();

  const overlay = document.createElement('div');
  overlay.className = 'lmd-lightbox';
  overlay.setAttribute('data-lmd-theme', theme);
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const stage = document.createElement('div');
  stage.className = 'lmd-lightbox-stage';

  if (type === 'svg' && svgHtml) {
    const card = document.createElement('div');
    card.className = 'lmd-lightbox-svg-card';
    card.innerHTML = svgHtml;
    stage.appendChild(card);
  } else {
    const img = document.createElement('img');
    img.src = src;
    img.alt = alt;
    img.addEventListener('click', (e) => {
      e.stopPropagation();
      img.classList.toggle('is-zoomed');
    });
    stage.appendChild(img);
  }

  overlay.appendChild(stage);

  if (alt) {
    const cap = document.createElement('div');
    cap.className = 'lmd-lightbox-caption';
    cap.textContent = alt;
    overlay.appendChild(cap);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'lmd-lightbox-close';
  closeBtn.setAttribute('aria-label', '关闭预览');
  closeBtn.innerHTML = '&times;';
  closeBtn.addEventListener('click', closeLightbox);
  overlay.appendChild(closeBtn);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeLightbox();
  });

  const onKey = (e) => {
    if (e.key === 'Escape') closeLightbox();
  };
  document.addEventListener('keydown', onKey);
  overlay._cleanup = () => document.removeEventListener('keydown', onKey);

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('is-visible'));
  activeLightbox = overlay;
}

export function closeLightbox() {
  if (!activeLightbox) return;
  const el = activeLightbox;
  activeLightbox = null;
  el._cleanup?.();
  el.classList.remove('is-visible');
  setTimeout(() => el.remove(), 200);
}

/**
 * Show floating footnote popover anchored to a `.lmd-fn-trigger` button.
 */
function showFootnotePopover(triggerEl, container) {
  clearTimeout(popoverHideTimer);
  hideFootnotePopover(true);

  const fnId = triggerEl.getAttribute('data-fn-id');
  const fnNum = triggerEl.getAttribute('data-fn-num');
  const fnHtml = triggerEl.getAttribute('data-fn-html') || '';
  const theme = container.closest('[data-lmd-theme]')?.getAttribute('data-lmd-theme') || 'light';

  const pop = document.createElement('div');
  pop.className = 'lmd-popover';
  pop.setAttribute('data-lmd-theme', theme);
  pop.innerHTML = `
    <div class="lmd-popover-head">
      <span>脚注 [${fnNum}]</span>
      <button type="button" class="lmd-popover-jump">跳至文末 ↓</button>
    </div>
    <div class="lmd-popover-body">${fnHtml}</div>
  `;

  document.body.appendChild(pop);

  // Compute smart viewport-clamped position
  const rect = triggerEl.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  let top = rect.top - popRect.height - 10;
  if (top < 12) top = rect.bottom + 10;
  let left = rect.left + rect.width / 2 - popRect.width / 2;
  left = Math.max(12, Math.min(window.innerWidth - popRect.width - 12, left));

  pop.style.top = `${top}px`;
  pop.style.left = `${left}px`;

  pop.addEventListener('mouseenter', () => clearTimeout(popoverHideTimer));
  pop.addEventListener('mouseleave', () => scheduleHidePopover());

  pop.querySelector('.lmd-popover-jump')?.addEventListener('click', () => {
    hideFootnotePopover(true);
    const target = container.querySelector(`#lmd-fn-${CSS.escape(fnId)}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.add('is-flash');
      setTimeout(() => target.classList.remove('is-flash'), 1600);
    }
  });

  requestAnimationFrame(() => pop.classList.add('is-visible'));
  activePopover = pop;
}

function scheduleHidePopover() {
  clearTimeout(popoverHideTimer);
  popoverHideTimer = setTimeout(() => hideFootnotePopover(false), 180);
}

function hideFootnotePopover(immediate = false) {
  if (!activePopover) return;
  const el = activePopover;
  activePopover = null;
  if (immediate) {
    el.remove();
  } else {
    el.classList.remove('is-visible');
    setTimeout(() => el.remove(), 160);
  }
}

/**
 * Attach delegated interactive event listeners to a LuminaMD container.
 * Safe to call once per container (idempotent via WeakSet/marker). Returns cleanup function.
 */
export function bindContainerInteractions(container, options = {}) {
  if (!container) return () => {};
  if (container._lmdBoundCleanup) return container._lmdBoundCleanup;

  const onClick = async (e) => {
    // 1. Copy button (code block, mermaid raw, math LaTeX)
    const copyBtn = e.target.closest('[data-action="copy-raw"]');
    if (copyBtn) {
      const text = copyBtn.getAttribute('data-copy-text') || '';
      const ok = await copyTextToClipboard(text);
      if (ok) {
        copyBtn.classList.add('is-copied');
        const label = copyBtn.querySelector('.lmd-copy-label');
        const prevText = label ? label.textContent : '';
        if (label) label.textContent = '已复制';
        clearTimeout(copyBtn._copyTimer);
        copyBtn._copyTimer = setTimeout(() => {
          copyBtn.classList.remove('is-copied');
          if (label) label.textContent = prevText || '复制';
        }, 1800);
      }
      return;
    }

    // 2. Code block word-wrap toggle
    const wrapBtn = e.target.closest('[data-action="code-wrap"]');
    if (wrapBtn) {
      const block = wrapBtn.closest('.lmd-code-block');
      if (block) {
        const wrapped = block.classList.toggle('is-wrapped');
        wrapBtn.setAttribute('aria-pressed', String(wrapped));
      }
      return;
    }

    // 3. Code block collapse / expand
    const collapseBtn = e.target.closest('[data-action="code-collapse"]');
    if (collapseBtn) {
      const block = collapseBtn.closest('.lmd-code-block');
      if (block) {
        const collapsed = block.classList.toggle('is-collapsed');
        const headerBtn = block.querySelector('.lmd-code-header [data-action="code-collapse"]');
        if (headerBtn) headerBtn.setAttribute('aria-expanded', String(!collapsed));
      }
      return;
    }

    // 4. Mermaid source/diagram toggle
    const mmdToggle = e.target.closest('[data-action="mermaid-toggle"]');
    if (mmdToggle) {
      const block = mmdToggle.closest('.lmd-mermaid-block');
      if (block) {
        const stage = block.querySelector('.lmd-mermaid-stage');
        const src = block.querySelector('.lmd-mermaid-source');
        const showingSrc = mmdToggle.classList.toggle('is-active');
        if (stage) stage.hidden = showingSrc;
        if (src) src.hidden = !showingSrc;
        const span = mmdToggle.querySelector('span');
        if (span) span.textContent = showingSrc ? '图表' : '源码';
      }
      return;
    }

    // 5. Mermaid fullscreen zoom lightbox
    const mmdZoom = e.target.closest('[data-action="mermaid-zoom"]');
    if (mmdZoom) {
      const block = mmdZoom.closest('.lmd-mermaid-block');
      const svg = block?.querySelector('.lmd-mermaid-stage svg');
      if (svg) {
        const theme = container.closest('[data-lmd-theme]')?.getAttribute('data-lmd-theme') || 'light';
        openLightbox({
          type: 'svg',
          svgHtml: svg.outerHTML,
          alt: block.querySelector('.lmd-mermaid-title')?.textContent?.trim() || 'Mermaid Diagram',
          theme,
        });
      }
      return;
    }

    // 6. Mermaid SVG download
    const mmdDownload = e.target.closest('[data-action="mermaid-download"]');
    if (mmdDownload) {
      const block = mmdDownload.closest('.lmd-mermaid-block');
      const svg = block?.querySelector('.lmd-mermaid-stage svg');
      if (svg) {
        const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'mermaid-diagram.svg';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      return;
    }

    // 7. Interactive Tabs (with cross-container group sync!)
    const tabBtn = e.target.closest('.lmd-tab-btn');
    if (tabBtn) {
      const tabsEl = tabBtn.closest('.lmd-tabs');
      if (!tabsEl) return;
      const idx = Number(tabBtn.getAttribute('data-tab-index') || 0);
      const tabKey = tabBtn.getAttribute('data-tab-key');
      const group = tabsEl.getAttribute('data-tab-group');

      activateTab(tabsEl, idx);

      // Sync other tab groups with the same `group` attribute
      if (group && tabKey) {
        const siblings = container.querySelectorAll(`.lmd-tabs[data-tab-group="${CSS.escape(group)}"]`);
        for (const sib of siblings) {
          if (sib === tabsEl) continue;
          const matchBtn = sib.querySelector(`.lmd-tab-btn[data-tab-key="${CSS.escape(tabKey)}"]`);
          if (matchBtn) {
            activateTab(sib, Number(matchBtn.getAttribute('data-tab-index') || 0));
          }
        }
      }
      return;
    }

    // 8. Collapsible Details card
    const detailsBtn = e.target.closest('.lmd-details-summary');
    if (detailsBtn) {
      const card = detailsBtn.closest('.lmd-details');
      if (card) {
        const isOpen = card.classList.toggle('is-open');
        detailsBtn.setAttribute('aria-expanded', String(isOpen));
      }
      return;
    }

    // 9. Interactive Task Checkbox + live progress bar update
    const checkbox = e.target.closest('.lmd-checkbox');
    if (checkbox && options.interactiveCheckboxes !== false) {
      const item = checkbox.closest('.lmd-task-item');
      const list = checkbox.closest('.lmd-task-list');
      if (item && list) {
        const checked = checkbox.classList.toggle('is-checked');
        item.classList.toggle('is-checked', checked);
        checkbox.setAttribute('aria-checked', String(checked));
        checkbox.innerHTML = checked
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
          : '';
        // Update preceding progress bar if present
        const progress = list.previousElementSibling;
        if (progress && progress.classList.contains('lmd-task-progress')) {
          const all = list.querySelectorAll(':scope > .lmd-task-item > .lmd-checkbox');
          const done = list.querySelectorAll(':scope > .lmd-task-item > .lmd-checkbox.is-checked');
          const pct = all.length ? Math.round((done.length / all.length) * 100) : 0;
          const stat = progress.querySelector('.lmd-task-progress-stat');
          const fill = progress.querySelector('.lmd-progress-fill');
          if (stat) stat.innerHTML = `${done.length} / ${all.length} · <strong>${pct}%</strong>`;
          if (fill) fill.style.width = `${pct}%`;
        }
      }
      return;
    }

    // 10. Image Lightbox click
    const img = e.target.closest('img[data-lightbox="true"]');
    if (img) {
      const theme = container.closest('[data-lmd-theme]')?.getAttribute('data-lmd-theme') || 'light';
      openLightbox({
        type: 'image',
        src: img.currentSrc || img.src,
        alt: img.title || img.alt || '',
        theme,
      });
      return;
    }

    // 11. Footnote trigger click (mobile & click-friendly)
    const fnTrigger = e.target.closest('.lmd-fn-trigger');
    if (fnTrigger) {
      showFootnotePopover(fnTrigger, container);
      return;
    }

    // 12. Heading anchor click -> smooth scroll & copy permalink
    const anchor = e.target.closest('.lmd-heading-anchor');
    if (anchor) {
      e.preventDefault();
      const href = anchor.getAttribute('href');
      if (href) {
        const url = `${location.origin}${location.pathname}${href}`;
        await copyTextToClipboard(url);
        const h = anchor.closest('.lmd-h');
        h?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const onMouseOver = (e) => {
    const fnTrigger = e.target.closest('.lmd-fn-trigger');
    if (fnTrigger) {
      showFootnotePopover(fnTrigger, container);
    }
  };

  const onMouseOut = (e) => {
    const fnTrigger = e.target.closest('.lmd-fn-trigger');
    if (fnTrigger) {
      scheduleHidePopover();
    }
  };

  const onDocClick = (e) => {
    if (activePopover && !activePopover.contains(e.target) && !e.target.closest('.lmd-fn-trigger')) {
      hideFootnotePopover(false);
    }
  };

  const onKeyDown = (e) => {
    // Keyboard accessibility for task checkboxes (Space / Enter)
    const checkbox = e.target.closest('.lmd-checkbox');
    if (checkbox && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      checkbox.click();
      return;
    }

    // Keyboard accessibility for Tabs (ArrowLeft / ArrowRight / Home / End)
    const tabBtn = e.target.closest('.lmd-tab-btn');
    if (tabBtn && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      const nav = tabBtn.closest('.lmd-tabs-nav');
      const buttons = nav ? Array.from(nav.querySelectorAll(':scope > .lmd-tab-btn')) : [];
      const curIdx = buttons.indexOf(tabBtn);
      if (curIdx === -1 || buttons.length < 2) return;
      e.preventDefault();
      let nextIdx = curIdx;
      if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % buttons.length;
      else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + buttons.length) % buttons.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = buttons.length - 1;
      buttons[nextIdx].focus();
      buttons[nextIdx].click();
    }
  };

  const onResize = () => syncTabIndicators(container);

  container.addEventListener('click', onClick);
  container.addEventListener('keydown', onKeyDown);
  container.addEventListener('mouseover', onMouseOver);
  container.addEventListener('mouseout', onMouseOut);
  document.addEventListener('click', onDocClick);
  window.addEventListener('resize', onResize, { passive: true });

  const cleanup = () => {
    container.removeEventListener('click', onClick);
    container.removeEventListener('keydown', onKeyDown);
    container.removeEventListener('mouseover', onMouseOver);
    container.removeEventListener('mouseout', onMouseOut);
    document.removeEventListener('click', onDocClick);
    window.removeEventListener('resize', onResize);
    delete container._lmdBoundCleanup;
  };
  container._lmdBoundCleanup = cleanup;
  return cleanup;
}
