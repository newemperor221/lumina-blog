/**
 * Lumina Notes — Public Blog SPA Controller
 * Powered by LuminaMD engine.
 */

import LuminaMD from '/static/vendor/luminamd/index.js?v=2.1.0';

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
  site_subtitle: '记录 AI 工程实践、系统折腾与技术思考的个人博客',
  hero_greeting: '你好，欢迎来到我的个人博客',
  author_name: '博主',
  author_bio: '',
  avatar_url: '',
  github_url: '',
  email: '',
  logo_url: '/static/logo.svg',
  footer_text: 'Powered by LuminaMD · 独立博客',
  about_markdown: '',
};
let isAdminUser = false;
let activeToc = null;
let activeArticleEl = null;
let activeTagFilter = '';
let searchDebounce = 0;
let searchHits = [];
let searchSelIdx = 0;

function getAvatarSrc() {
  const custom = (siteSettings.avatar_url || '').trim();
  if (custom && /^(?:\/|https?:\/\/)/i.test(custom)) return custom;
  const logo = (siteSettings.logo_url || '/static/logo.svg').trim();
  return /^(?:\/|https?:\/\/)/i.test(logo) ? logo : '/static/logo.svg';
}

function getSafeImageUrl(url = '') {
  const clean = String(url || '').trim();
  return /^(?:\/|https?:\/\/)/i.test(clean) ? clean : '';
}

function getAvatarColor(name = '') {
  const palette = ['#5e6ad2', '#7c3aed', '#0ea5e9', '#059669', '#d97706', '#e11d48', '#4f46e5'];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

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
        .map((p, idx) => {
          const cover = getSafeImageUrl(p.cover_image);
          const featuredCover = cover && p.pinned && idx === 0;
          return `
      <a class="post-card${featuredCover ? ' is-featured-cover' : ''}" href="/post/${encodeURIComponent(p.slug)}" data-nav="/post/${encodeURIComponent(p.slug)}">
        ${featuredCover ? `<div class="post-card-cover"><img src="${escapeHtml(cover)}" alt="${escapeHtml(p.title)}" loading="lazy" /></div>` : ''}
        <div class="post-card-body">
          <div class="post-card-meta">
            ${p.pinned ? '<span class="pin-pill">置顶</span>' : ''}
            <span class="ai-pill">✦ ${escapeHtml(p.ai_model || 'AI 协作')}</span>
            <span class="mono-num">${formatDate(p.published_at || p.created_at)}</span>
            <span>·</span>
            <span><span class="mono-num">${p.reading_minutes}</span> 分钟阅读</span>
            ${p.likes ? `<span>· ♥ <span class="mono-num">${p.likes}</span></span>` : ''}
            ${p.comment_count ? `<span>· 💬 <span class="mono-num">${p.comment_count}</span></span>` : ''}
          </div>
          <h2 class="post-card-title">${escapeHtml(p.title)}</h2>
          <p class="post-card-summary">${escapeHtml(p.summary)}</p>
          ${
            p.tags?.length
              ? `<div class="post-card-tags">${p.tags.map((t) => `<span class="mini-tag"># ${escapeHtml(t)}</span>`).join('')}</div>`
              : ''
          }
        </div>
        ${cover && !featuredCover ? `<div class="post-card-cover"><img src="${escapeHtml(cover)}" alt="${escapeHtml(p.title)}" loading="lazy" /></div>` : ''}
      </a>`;
        })
        .join('')
    : `<div class="empty-state">暂无匹配的文章内容</div>`;

  const socialLinks = [
    `<a class="social-pill" href="/about" data-nav="/about">关于我</a>`,
    siteSettings.github_url
      ? `<a class="social-pill" href="${escapeHtml(siteSettings.github_url)}" target="_blank" rel="noopener">GitHub ↗</a>`
      : '',
    siteSettings.email
      ? `<a class="social-pill" href="mailto:${escapeHtml(siteSettings.email)}">邮箱联系</a>`
      : '',
    `<a class="social-pill" href="/rss.xml" target="_blank" rel="noopener">RSS 订阅</a>`,
  ]
    .filter(Boolean)
    .join('');

  appRoot.innerHTML = `
    <div class="home-wrap">
      <section class="hero-section">
        <div class="hero-profile">
          <div class="hero-avatar-wrap">
            <img class="hero-avatar" src="${escapeHtml(getAvatarSrc())}" alt="${escapeHtml(siteSettings.author_name)}" />
            <span class="hero-online-dot" title="持续更新中"></span>
          </div>
          <div class="hero-info">
            <div class="hero-greeting">${escapeHtml(siteSettings.hero_greeting || `你好，我是 ${siteSettings.author_name}`)}</div>
            <h1 class="hero-title">${escapeHtml(siteSettings.site_title)}</h1>
            <p class="hero-subtitle">${escapeHtml(siteSettings.author_bio || siteSettings.site_subtitle)}</p>
            <div class="hero-bottom-row">
              <div class="hero-social">${socialLinks}</div>
              <div class="hero-stats">
                <span><strong>${stats.published_count}</strong> 篇文章</span>
                <span><strong>${stats.tag_count}</strong> 个标签</span>
                <span>累计 <strong>${stats.total_words.toLocaleString()}</strong> 字</span>
              </div>
            </div>
          </div>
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

  const safeCover = getSafeImageUrl(post.cover_image);
  const likedPosts = JSON.parse(localStorage.getItem('lmb_liked_posts') || '[]');
  const alreadyLiked = likedPosts.includes(post.id);

  appRoot.innerHTML = `
    <div class="article-layout">
      <div class="article-main">
        <a href="/" class="article-back" data-nav="/">← 返回文章列表</a>
        <header class="article-header">
          <h1 class="article-title">${escapeHtml(post.title)}</h1>
          <div class="article-meta-bar">
            <div class="article-meta-left">
              <span class="ai-pill">✦ ${escapeHtml(post.ai_model || 'AI 协作')}</span>
              <span class="mono-num">${formatDate(post.published_at || post.created_at)}</span>
              <span>·</span>
              <span><span class="mono-num">${post.word_count.toLocaleString()}</span> 字</span>
              <span>·</span>
              <span>约 <span class="mono-num">${post.reading_minutes}</span> 分钟</span>
              <span>·</span>
              <span><span class="mono-num">${post.views}</span> 次阅读</span>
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

        ${
          safeCover
            ? `<div class="article-cover-banner"><img src="${escapeHtml(safeCover)}" alt="${escapeHtml(post.title)}" /></div>`
            : ''
        }

        <article class="lumina-md" id="articleBody"></article>

        <section class="article-engage">
          <div class="like-bar">
            <button type="button" class="like-btn${alreadyLiked ? ' is-liked' : ''}" id="btnLikePost">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
              <span>${alreadyLiked ? '已点赞支持' : '觉得不错，点个赞'}</span>
              <strong id="likeCountVal">${post.likes || 0}</strong>
            </button>
          </div>

          <div class="author-card">
            <img class="author-card-avatar" src="${escapeHtml(getAvatarSrc())}" alt="${escapeHtml(siteSettings.author_name)}" />
            <div class="author-card-info">
              <div class="author-card-name">${escapeHtml(siteSettings.author_name)}</div>
              <div class="author-card-bio">${escapeHtml(siteSettings.author_bio || siteSettings.site_subtitle)}</div>
            </div>
            <a class="subtle-btn" href="/about" data-nav="/about">关于我 →</a>
          </div>
        </section>

        <section class="comments-section" id="commentsSection">
          <h3 class="comments-heading">评论交流 <span class="comments-count-badge" id="commentsCount">${post.comment_count || 0}</span></h3>
          <form class="comment-form" id="commentForm">
            <div class="comment-form-row">
              <input type="text" class="comment-input" id="commentAuthor" maxlength="40" required placeholder="${isAdminUser ? `${escapeHtml(siteSettings.author_name)}（博主）` : '你的昵称 *'}" value="${isAdminUser ? escapeHtml(siteSettings.author_name) : ''}" />
              <input type="url" class="comment-input" id="commentWebsite" maxlength="200" placeholder="个人主页 / GitHub（可选，https://...）" />
            </div>
            <input type="text" id="commentHp" tabindex="-1" autocomplete="off" style="display:none" aria-hidden="true" />
            <textarea class="comment-textarea" id="commentContent" maxlength="2000" required placeholder="写下你的想法、补充或问题…"></textarea>
            <div class="comment-form-foot">
              <span class="comment-hint">${isAdminUser ? '当前已登录管理员，回复将自动显示「博主」徽章' : '文明交流，支持换行'}</span>
              <button type="submit" class="write-btn" style="border:0;cursor:pointer">发表评论</button>
            </div>
          </form>
          <div class="comment-list" id="commentList"><div class="loading-shell" style="padding:20px 0">加载评论中…</div></div>
        </section>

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

  // Like button
  const likeBtn = document.getElementById('btnLikePost');
  const likeCountVal = document.getElementById('likeCountVal');
  likeBtn?.addEventListener('click', async () => {
    const liked = JSON.parse(localStorage.getItem('lmb_liked_posts') || '[]');
    if (liked.includes(post.id)) {
      showToast('你已经给这篇点过赞啦 ♥');
      return;
    }
    try {
      const res = await fetch(`/api/posts/${post.id}/like`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '点赞失败');
      likeCountVal.textContent = String(data.likes);
      likeBtn.classList.add('is-liked');
      likeBtn.querySelector('span').textContent = '已点赞支持';
      liked.push(post.id);
      localStorage.setItem('lmb_liked_posts', JSON.stringify(liked));
      showToast('感谢点赞支持 ♥');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Comments loader & submitter
  const commentListEl = document.getElementById('commentList');
  const commentsCountEl = document.getElementById('commentsCount');
  const commentForm = document.getElementById('commentForm');

  async function loadComments() {
    try {
      const { comments } = await apiGet(`/api/posts/${post.id}/comments`);
      commentsCountEl.textContent = String(comments.length);
      if (!comments.length) {
        commentListEl.innerHTML = '<div class="empty-state" style="padding:28px 16px;font-size:0.86rem">还没有评论，来做第一个留言的人吧 👋</div>';
        return;
      }
      commentListEl.innerHTML = comments
        .map((c) => {
          const initial = (c.author || '?').slice(0, 1).toUpperCase();
          const avatarHtml = c.is_admin
            ? `<div class="comment-avatar"><img src="${escapeHtml(getAvatarSrc())}" alt="${escapeHtml(c.author)}" /></div>`
            : `<div class="comment-avatar" style="background:${getAvatarColor(c.author)}">${escapeHtml(initial)}</div>`;
          const authorTag = c.website
            ? `<a class="comment-author" href="${escapeHtml(c.website)}" target="_blank" rel="noopener noreferrer nofollow">${escapeHtml(c.author)}</a>`
            : `<span class="comment-author">${escapeHtml(c.author)}</span>`;
          return `
          <div class="comment-item" data-comment-id="${c.id}">
            ${avatarHtml}
            <div class="comment-body-col">
              <div class="comment-meta">
                <div class="comment-author-row">
                  ${authorTag}
                  ${c.is_admin ? '<span class="owner-badge">博主</span>' : ''}
                  <span class="comment-date">${formatDate(c.created_at)}</span>
                </div>
                ${isAdminUser ? `<button type="button" class="comment-del-btn" data-del-comment="${c.id}">删除</button>` : ''}
              </div>
              <div class="comment-text">${escapeHtml(c.content)}</div>
            </div>
          </div>`;
        })
        .join('');

      commentListEl.querySelectorAll('[data-del-comment]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('确定删除这条评论吗？')) return;
          const cid = btn.getAttribute('data-del-comment');
          const res = await fetch(`/api/comments/${cid}`, { method: 'DELETE' });
          if (res.ok) {
            showToast('评论已删除');
            loadComments();
          }
        });
      });
    } catch {
      commentListEl.innerHTML = '<div class="empty-state" style="padding:20px">评论加载失败</div>';
    }
  }

  commentForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const author = document.getElementById('commentAuthor').value.trim();
    const website = document.getElementById('commentWebsite').value.trim();
    const content = document.getElementById('commentContent').value.trim();
    const hp = document.getElementById('commentHp').value;
    if (!author || !content) return;
    try {
      const res = await fetch(`/api/posts/${post.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ author, website, content, hp }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '发表失败');
      document.getElementById('commentContent').value = '';
      showToast('评论发表成功 ✓');
      await loadComments();
    } catch (err) {
      showToast(err.message);
    }
  });

  loadComments();
}

async function renderAbout() {
  cleanupReader();
  document.title = `关于 — ${siteSettings.site_title}`;
  const stats = await apiGet('/api/stats');
  const socialLinks = [
    siteSettings.github_url
      ? `<a class="social-pill" href="${escapeHtml(siteSettings.github_url)}" target="_blank" rel="noopener">GitHub ↗</a>`
      : '',
    siteSettings.email
      ? `<a class="social-pill" href="mailto:${escapeHtml(siteSettings.email)}">${escapeHtml(siteSettings.email)}</a>`
      : '',
    `<a class="social-pill" href="/rss.xml" target="_blank" rel="noopener">RSS 订阅</a>`,
  ]
    .filter(Boolean)
    .join('');

  appRoot.innerHTML = `
    <div class="about-wrap">
      <section class="about-hero">
        <img class="about-avatar" src="${escapeHtml(getAvatarSrc())}" alt="${escapeHtml(siteSettings.author_name)}" />
        <div>
          <h1>${escapeHtml(siteSettings.author_name)}</h1>
          <p>${escapeHtml(siteSettings.author_bio || siteSettings.site_subtitle)}</p>
          <div class="hero-social">${socialLinks} <span class="social-pill" style="cursor:default">${stats.published_count} 篇文章 · ${stats.total_words.toLocaleString()} 字</span></div>
        </div>
      </section>
      <article class="lumina-md" id="aboutBody"></article>
    </div>
  `;

  const aboutEl = document.getElementById('aboutBody');
  activeArticleEl = aboutEl;
  await engine.mount(aboutEl, siteSettings.about_markdown || '欢迎来到我的个人博客。');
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
    } else if (pathname.startsWith('/about')) {
      await renderAbout();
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
    const [settingsData, authData] = await Promise.all([
      apiGet('/api/settings'),
      apiGet('/api/auth/me').catch(() => ({ authenticated: false })),
    ]);
    siteSettings = settingsData;
    isAdminUser = Boolean(authData?.authenticated);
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
