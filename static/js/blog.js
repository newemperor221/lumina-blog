/**
 * Lumina Notes — Public Blog SPA Controller
 * Powered by LuminaMD engine.
 */

import LuminaMD from '/static/vendor/luminamd/index.js';

const htmlRoot = document.documentElement;
const appRoot = document.getElementById('appRoot');
const readingProgressEl = document.getElementById('readingProgress');
const navSiteTitleEl = document.getElementById('navSiteTitle');
const navSiteLogoEl = document.getElementById('navSiteLogo');
const footerTextEl = document.getElementById('footerText');
const footerGithubEl = document.getElementById('footerGithub');
const themeToggleBtn = document.getElementById('themeToggle');
const iconAuto = document.getElementById('iconAuto');
const iconSun = document.getElementById('iconSun');
const iconMoon = document.getElementById('iconMoon');
const toastEl = document.getElementById('blogToast');

// Search modal
const searchModal = document.getElementById('searchModal');
const searchOpenBtn = document.getElementById('searchOpenBtn');
const searchCloseBtn = document.getElementById('searchCloseBtn');
const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');

const systemDarkMq = window.matchMedia('(prefers-color-scheme: dark)');
let themePref = localStorage.getItem('lmb_theme') || 'auto';
if (!['auto', 'light', 'dark'].includes(themePref)) themePref = 'auto';

function resolveTheme(pref) {
  if (pref === 'dark' || pref === 'light') return pref;
  return systemDarkMq.matches ? 'dark' : 'light';
}

const engine = new LuminaMD({
  theme: resolveTheme(themePref),
  cjkSpacing: true,
  taskProgress: true,
  headingAnchors: true,
  autoCollapseLines: 22,
});

let siteSettings = {
  site_title: 'Lumina Notes',
  site_subtitle: 'AI 协作驱动的现代技术笔记',
  author_name: 'AI 笔记作者',
  author_bio: '',
  github_url: '',
  footer_text: 'Powered by LuminaMD',
};
let activeToc = null;
let activeArticleEl = null;
let activeTagFilter = '';
let searchDebounce = 0;
let searchHits = [];
let searchSelIdx = 0;

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatDate(iso = '') {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

let toastTimer = 0;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2400);
}

async function apiGet(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ==================== Theme Sync (Auto / Light / Dark) ====================

function applyThemePreference(pref, notify = false) {
  themePref = ['auto', 'light', 'dark'].includes(pref) ? pref : 'auto';
  localStorage.setItem('lmb_theme', themePref);

  const resolved = resolveTheme(themePref);
  htmlRoot.setAttribute('data-lmd-theme', resolved);

  if (iconAuto) iconAuto.style.display = themePref === 'auto' ? '' : 'none';
  iconSun.style.display = themePref === 'light' ? '' : 'none';
  iconMoon.style.display = themePref === 'dark' ? '' : 'none';

  const labelMap = {
    auto: `主题：跟随系统（当前${resolved === 'dark' ? '暗黑' : '亮色'}）`,
    light: '主题：固定亮色（点击切换）',
    dark: '主题：固定暗黑（点击切换）',
  };
  themeToggleBtn.title = labelMap[themePref];
  engine.setTheme(resolved, activeArticleEl);

  if (notify) {
    const toastMap = {
      auto: `已恢复自动跟随系统（当前${resolved === 'dark' ? '暗黑' : '亮色'}）`,
      light: '已切换至亮色主题',
      dark: '已切换至暗黑主题',
    };
    showToast(toastMap[themePref]);
  }
}

applyThemePreference(themePref, false);

// Live OS theme change listener when in 'auto' mode
systemDarkMq.addEventListener('change', () => {
  if (themePref === 'auto') {
    applyThemePreference('auto', false);
  }
});

// Smart 3-state cycle: first click from 'auto' ALWAYS flips visually right away
themeToggleBtn.addEventListener('click', () => {
  const sysTheme = systemDarkMq.matches ? 'dark' : 'light';
  const oppTheme = sysTheme === 'dark' ? 'light' : 'dark';
  let next;
  if (themePref === 'auto') next = oppTheme;
  else if (themePref === oppTheme) next = sysTheme;
  else next = 'auto';
  applyThemePreference(next, true);
});

// ==================== Reading Progress ====================

function updateReadingProgress() {
  if (!activeArticleEl) {
    readingProgressEl.classList.remove('is-active');
    readingProgressEl.style.width = '0%';
    return;
  }
  const docHeight = document.documentElement.scrollHeight - window.innerHeight;
  const pct = docHeight > 0 ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)) : 0;
  readingProgressEl.classList.add('is-active');
  readingProgressEl.style.width = `${pct.toFixed(1)}%`;
}

window.addEventListener('scroll', updateReadingProgress, { passive: true });

// ==================== Router ====================

function navigate(path, push = true) {
  if (push && location.pathname + location.search !== path) {
    history.pushState(null, '', path);
  }
  renderRoute();
}

document.addEventListener('click', (e) => {
  const link = e.target.closest('a[data-nav]');
  if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  navigate(link.getAttribute('data-nav'));
});

window.addEventListener('popstate', () => renderRoute());

function setActiveNav(pathname) {
  document.querySelectorAll('.site-nav .nav-item[data-nav]').forEach((el) => {
    const target = el.getAttribute('data-nav');
    const active = target === '/' ? pathname === '/' || pathname.startsWith('/post/') : pathname.startsWith(target);
    el.classList.toggle('is-active', active);
  });
}

function cleanupReader() {
  if (activeToc) {
    activeToc.destroy();
    activeToc = null;
  }
  activeArticleEl = null;
  updateReadingProgress();
}

// ==================== Views ====================

async function renderHome(tag = '') {
  cleanupReader();
  activeTagFilter = tag;
  document.title = siteSettings.site_title;

  const [stats, tagsRes, postsRes] = await Promise.all([
    apiGet('/api/stats'),
    apiGet('/api/tags'),
    apiGet(`/api/posts?status=published${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`),
  ]);

  const tags = tagsRes.tags || [];
  const posts = postsRes.posts || [];
  const TAG_COLLAPSE_LIMIT = 10;
  let tagsExpanded = false;

  const renderTagChips = () => {
    const visibleTags = tagsExpanded ? tags : tags.slice(0, TAG_COLLAPSE_LIMIT);
    // Ensure currently selected tag is always visible even when collapsed
    if (!tagsExpanded && tag && !visibleTags.some((t) => t.name === tag)) {
      const selectedObj = tags.find((t) => t.name === tag);
      if (selectedObj) visibleTags.push(selectedObj);
    }

    const chips = [
      `<button type="button" class="tag-chip${!tag ? ' is-active' : ''}" data-filter-tag="">全部 <span class="tag-count">${stats.published_count}</span></button>`,
      ...visibleTags.map(
        (t) =>
          `<button type="button" class="tag-chip${tag === t.name ? ' is-active' : ''}" data-filter-tag="${escapeHtml(
            t.name
          )}">${escapeHtml(t.name)} <span class="tag-count">${t.count}</span></button>`
      ),
    ];

    if (tags.length > TAG_COLLAPSE_LIMIT) {
      const hiddenCount = tags.length - visibleTags.length;
      chips.push(
        `<button type="button" class="tag-chip tag-toggle-btn" id="tagToggleBtn">${
          tagsExpanded ? '收起标签 ↑' : `展开更多 (+${hiddenCount})`
        }</button>`
      );
    }

    const barEl = document.getElementById('homeTagBar');
    if (!barEl) return;
    barEl.innerHTML = chips.join('');

    barEl.querySelectorAll('[data-filter-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTag = btn.getAttribute('data-filter-tag');
        navigate(nextTag ? `/?tag=${encodeURIComponent(nextTag)}` : '/');
      });
    });

    document.getElementById('tagToggleBtn')?.addEventListener('click', () => {
      tagsExpanded = !tagsExpanded;
      renderTagChips();
    });
  };

  const postsHtml = posts.length
    ? posts
        .map(
          (p) => `
      <a class="post-card" href="/post/${encodeURIComponent(p.slug)}" data-nav="/post/${encodeURIComponent(p.slug)}">
        <div class="post-card-meta">
          ${p.pinned ? '<span class="pin-pill">置顶</span>' : ''}
          <span class="ai-pill">✦ ${escapeHtml(p.ai_model || 'AI 协作')}</span>
          <span>${formatDate(p.published_at || p.created_at)}</span>
          <span>·</span>
          <span>${p.reading_minutes} 分钟阅读</span>
          <span>·</span>
          <span>${p.word_count.toLocaleString()} 字</span>
        </div>
        <h2 class="post-card-title">${escapeHtml(p.title)}</h2>
        <p class="post-card-summary">${escapeHtml(p.summary)}</p>
        ${
          p.tags?.length
            ? `<div class="post-card-tags">${p.tags.map((t) => `<span class="mini-tag"># ${escapeHtml(t)}</span>`).join('')}</div>`
            : ''
        }
      </a>`
        )
        .join('')
    : `<div class="empty-state">暂无匹配的笔记内容</div>`;

  appRoot.innerHTML = `
    <div class="home-wrap">
      <section class="hero-section">
        <div class="hero-eyebrow"><span class="hero-dot"></span><span>AI 技术笔记知识库</span></div>
        <h1 class="hero-title">${escapeHtml(siteSettings.site_title)}</h1>
        <p class="hero-subtitle">${escapeHtml(siteSettings.site_subtitle)}</p>
        <div class="hero-stats">
          <span><strong>${stats.published_count}</strong> 篇已发布笔记</span>
          <span><strong>${stats.tag_count}</strong> 个主题标签</span>
          <span>累计 <strong>${stats.total_words.toLocaleString()}</strong> 字</span>
        </div>
      </section>
      <div class="tag-bar" id="homeTagBar"></div>
      <section class="post-list">${postsHtml}</section>
    </div>
  `;

  renderTagChips();
}

async function renderArticle(slug) {
  cleanupReader();
  appRoot.innerHTML = '<div class="loading-shell">正在渲染笔记…</div>';

  let post;
  try {
    post = await apiGet(`/api/posts/${encodeURIComponent(slug)}`);
  } catch {
    appRoot.innerHTML = `<div class="home-wrap"><div class="empty-state">未找到该篇笔记，<a href="/" data-nav="/">返回首页</a></div></div>`;
    return;
  }

  document.title = `${post.title} — ${siteSettings.site_title}`;

  const pagerHtml =
    post.prev_post || post.next_post
      ? `<nav class="article-pager" aria-label="相邻文章">
          ${
            post.prev_post
              ? `<a class="pager-card" href="/post/${encodeURIComponent(post.prev_post.slug)}" data-nav="/post/${encodeURIComponent(post.prev_post.slug)}">
                  <div class="pager-label">← 上一篇</div>
                  <div class="pager-title">${escapeHtml(post.prev_post.title)}</div>
                </a>`
              : '<div></div>'
          }
          ${
            post.next_post
              ? `<a class="pager-card is-next" href="/post/${encodeURIComponent(post.next_post.slug)}" data-nav="/post/${encodeURIComponent(post.next_post.slug)}">
                  <div class="pager-label">下一篇 →</div>
                  <div class="pager-title">${escapeHtml(post.next_post.title)}</div>
                </a>`
              : '<div></div>'
          }
        </nav>`
      : '';

  appRoot.innerHTML = `
    <div class="article-layout">
      <div class="article-main">
        <a href="/" class="article-back" data-nav="/">← 返回笔记列表</a>
        <header class="article-header">
          <h1 class="article-title">${escapeHtml(post.title)}</h1>
          <div class="article-meta-bar">
            <div class="article-meta-left">
              <span class="ai-pill">✦ ${escapeHtml(post.ai_model || 'AI 协作')}</span>
              <span>${formatDate(post.published_at || post.created_at)}</span>
              <span>·</span>
              <span>${post.word_count.toLocaleString()} 字</span>
              <span>·</span>
              <span>约 ${post.reading_minutes} 分钟</span>
              <span>·</span>
              <span>${post.views} 次阅读</span>
            </div>
            <div class="article-actions">
              <button type="button" class="subtle-btn" id="btnExportImg">长图</button>
              <button type="button" class="subtle-btn" id="btnExportPdf">PDF</button>
              <button type="button" class="subtle-btn" id="btnExportHtml">HTML</button>
              <a class="subtle-btn" href="/admin?edit=${post.id}">编辑</a>
            </div>
          </div>
          ${
            post.tags?.length
              ? `<div class="article-tags-row">${post.tags
                  .map(
                    (t) =>
                      `<a class="mini-tag" style="text-decoration:none" href="/?tag=${encodeURIComponent(t)}" data-nav="/?tag=${encodeURIComponent(t)}"># ${escapeHtml(t)}</a>`
                  )
                  .join('')}</div>`
              : ''
          }
        </header>

        <article class="lumina-md" id="articleBody"></article>
        ${pagerHtml}
      </div>

      <aside class="article-toc-aside" id="articleToc" aria-label="文章目录"></aside>
    </div>
  `;

  const bodyEl = document.getElementById('articleBody');
  const tocEl = document.getElementById('articleToc');
  activeArticleEl = bodyEl;

  // Strip redundant leading H1 if it matches or overlaps closely with the page header title
  let mdBody = post.content || '';
  const firstLine = mdBody.trimStart().split('\n')[0] || '';
  if (firstLine.startsWith('# ')) {
    const cleanH1 = firstLine.replace(/^#\s+/, '').replace(/::badge\[[^\]]+\](?:\{[^}]*\})?/g, '').trim();
    const titleNorm = post.title.trim();
    if (
      cleanH1 &&
      (titleNorm === cleanH1 ||
        titleNorm.startsWith(cleanH1) ||
        cleanH1.startsWith(titleNorm))
    ) {
      mdBody = mdBody.trimStart().slice(firstLine.length).trimStart();
    }
  }

  // Mount TOC immediately from parsed headings so it never waits for Mermaid/KaTeX CDN fetch
  activeToc = engine.mountToc(tocEl, bodyEl, {
    scrollContainer: window,
    maxDepth: 3,
    title: '本篇目录',
  });
  const instantToc = engine.extractToc(mdBody);
  activeToc.update(instantToc.flat);

  const result = await engine.mount(bodyEl, mdBody);
  activeToc.update(result.headings);
  updateReadingProgress();

  // Export buttons
  document.getElementById('btnExportHtml')?.addEventListener('click', () => {
    engine.exportHtml(bodyEl, { title: post.title, filename: `${post.slug}.html` });
    showToast('已导出独立排版 HTML');
  });
  document.getElementById('btnExportPdf')?.addEventListener('click', () => {
    showToast('正在准备打印级 A4 PDF…');
    engine.exportPdf(bodyEl, { title: post.title });
  });
  document.getElementById('btnExportImg')?.addEventListener('click', async () => {
    showToast('正在生成 2x Retina 高清长图…');
    const res = await engine.exportImage(bodyEl, {
      title: post.title,
      filename: `${post.slug}.png`,
      watermark: siteSettings.site_title,
    });
    showToast(`高清长图已导出 (${res.width}×${res.height}px)`);
  });
}

async function renderArchive() {
  cleanupReader();
  document.title = `归档 — ${siteSettings.site_title}`;
  const { posts } = await apiGet('/api/posts?status=published&limit=200');

  const byYear = new Map();
  for (const p of posts) {
    const dateStr = formatDate(p.published_at || p.created_at);
    const year = dateStr.slice(0, 4) || '未知';
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push({ ...p, dateStr });
  }

  const sections = Array.from(byYear.entries())
    .map(
      ([year, items]) => `
      <section class="archive-year">
        <h2 class="archive-year-title">${year} <span style="font-size:0.78rem;color:var(--lmd-ink-faint);font-weight:500">(${items.length})</span></h2>
        <div class="archive-list">
          ${items
            .map(
              (p) => `
            <a class="archive-row" href="/post/${encodeURIComponent(p.slug)}" data-nav="/post/${encodeURIComponent(p.slug)}">
              <span class="archive-date">${p.dateStr.slice(5)}</span>
              <span class="archive-title">${escapeHtml(p.title)}</span>
              <span class="ai-pill">✦ ${escapeHtml(p.ai_model || 'AI 协作')}</span>
            </a>`
            )
            .join('')}
        </div>
      </section>`
    )
    .join('');

  appRoot.innerHTML = `
    <div class="page-head">
      <h1>时间线归档</h1>
      <p>按发布年份收录的全部 ${posts.length} 篇 AI 技术笔记</p>
    </div>
    <div class="archive-wrap">${sections || '<div class="empty-state">暂无归档文章</div>'}</div>
  `;
}

async function renderTags() {
  cleanupReader();
  document.title = `标签 — ${siteSettings.site_title}`;
  const { tags } = await apiGet('/api/tags');

  appRoot.innerHTML = `
    <div class="page-head">
      <h1>主题标签</h1>
      <p>按技术领域快速筛选笔记</p>
    </div>
    <div class="tags-wrap">
      <div class="tags-grid">
        ${
          tags.length
            ? tags
                .map(
                  (t) =>
                    `<a class="tag-card" href="/?tag=${encodeURIComponent(t.name)}" data-nav="/?tag=${encodeURIComponent(
                      t.name
                    )}"><span># ${escapeHtml(t.name)}</span><span>${t.count}</span></a>`
                )
                .join('')
            : '<div class="empty-state">暂无标签</div>'
        }
      </div>
    </div>
  `;
}

async function renderRoute() {
  const pathname = location.pathname;
  const params = new URLSearchParams(location.search);
  setActiveNav(pathname);
  window.scrollTo({ top: 0 });

  try {
    if (pathname.startsWith('/post/')) {
      const slug = decodeURIComponent(pathname.slice('/post/'.length).replace(/\/$/, ''));
      await renderArticle(slug);
    } else if (pathname.startsWith('/archive')) {
      await renderArchive();
    } else if (pathname.startsWith('/tags')) {
      await renderTags();
    } else {
      await renderHome(params.get('tag') || '');
    }
  } catch (err) {
    console.error(err);
    appRoot.innerHTML = '<div class="home-wrap"><div class="empty-state">加载失败，请刷新重试</div></div>';
  }
}

// ==================== Spotlight ⌘K Search ====================

function openSearch() {
  searchModal.hidden = false;
  searchInput.value = '';
  searchHits = [];
  searchSelIdx = 0;
  searchResults.innerHTML = '<div class="search-hint">输入关键词即时检索标题、正文、标签或 AI 模型</div>';
  requestAnimationFrame(() => searchInput.focus());
}

function closeSearch() {
  searchModal.hidden = true;
}

function renderSearchHits() {
  if (!searchHits.length) {
    searchResults.innerHTML = '<div class="search-hint">未找到相关笔记</div>';
    return;
  }
  searchResults.innerHTML = searchHits
    .map(
      (p, idx) => `
      <a class="search-hit${idx === searchSelIdx ? ' is-selected' : ''}" href="/post/${encodeURIComponent(
        p.slug
      )}" data-hit-slug="${escapeHtml(p.slug)}">
        <div class="search-hit-title">${escapeHtml(p.title)}</div>
        <div class="search-hit-sub">${formatDate(p.published_at || p.created_at)} · ${escapeHtml(p.ai_model)} · ${escapeHtml(p.summary)}</div>
      </a>`
    )
    .join('');

  searchResults.querySelectorAll('.search-hit').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      closeSearch();
      navigate(`/post/${encodeURIComponent(el.getAttribute('data-hit-slug'))}`);
    });
  });
}

searchInput.addEventListener('input', () => {
  clearTimeout(searchDebounce);
  const q = searchInput.value.trim();
  if (!q) {
    searchHits = [];
    searchResults.innerHTML = '<div class="search-hint">输入关键词即时检索标题、正文、标签或 AI 模型</div>';
    return;
  }
  searchDebounce = setTimeout(async () => {
    try {
      const { posts } = await apiGet(`/api/posts?status=published&q=${encodeURIComponent(q)}&limit=12`);
      searchHits = posts || [];
      searchSelIdx = 0;
      renderSearchHits();
    } catch {
      searchResults.innerHTML = '<div class="search-hint">搜索请求失败</div>';
    }
  }, 150);
});

searchOpenBtn.addEventListener('click', openSearch);
searchCloseBtn.addEventListener('click', closeSearch);
searchModal.addEventListener('click', (e) => {
  if (e.target === searchModal) closeSearch();
});

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (searchModal.hidden) openSearch();
    else closeSearch();
    return;
  }
  if (!searchModal.hidden) {
    if (e.key === 'Escape') {
      closeSearch();
    } else if (e.key === 'ArrowDown' && searchHits.length) {
      e.preventDefault();
      searchSelIdx = (searchSelIdx + 1) % searchHits.length;
      renderSearchHits();
    } else if (e.key === 'ArrowUp' && searchHits.length) {
      e.preventDefault();
      searchSelIdx = (searchSelIdx - 1 + searchHits.length) % searchHits.length;
      renderSearchHits();
    } else if (e.key === 'Enter' && searchHits[searchSelIdx]) {
      e.preventDefault();
      const slug = searchHits[searchSelIdx].slug;
      closeSearch();
      navigate(`/post/${encodeURIComponent(slug)}`);
    }
  }
});

// ==================== Bootstrap ====================

async function init() {
  try {
    siteSettings = await apiGet('/api/settings');
    navSiteTitleEl.textContent = siteSettings.site_title;
    const logoUrl = (siteSettings.logo_url || '').trim();
    if (navSiteLogoEl && logoUrl && /^(?:\/|https?:\/\/)/i.test(logoUrl)) {
      navSiteLogoEl.src = logoUrl;
    }
    footerTextEl.textContent = siteSettings.footer_text || `Powered by LuminaMD · ${siteSettings.site_title}`;
    if (siteSettings.github_url) {
      footerGithubEl.href = siteSettings.github_url;
      footerGithubEl.style.display = '';
    } else {
      footerGithubEl.style.display = 'none';
    }
  } catch (err) {
    console.warn('Settings load failed:', err);
  }
  await renderRoute();
}

init();
