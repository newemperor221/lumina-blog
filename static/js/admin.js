/**
 * Lumina Notes — Writing Studio & Admin Controller
 */

import LuminaMD from '/static/vendor/luminamd/index.js?v=2.0.1';

const htmlRoot = document.documentElement;
const loginScreen = document.getElementById('loginScreen');
const loginForm = document.getElementById('loginForm');
const loginPassword = document.getElementById('loginPassword');
const loginError = document.getElementById('loginError');
const studioShell = document.getElementById('studioShell');
const studioSiteTitle = document.getElementById('studioSiteTitle');
const studioSiteLogo = document.getElementById('studioSiteLogo');
const defaultPwBanner = document.getElementById('defaultPwBanner');
const themeToggle = document.getElementById('themeToggle');
const logoutBtn = document.getElementById('logoutBtn');
const toastEl = document.getElementById('adminToast');

// Views
const editorView = document.getElementById('editorView');
const settingsView = document.getElementById('settingsView');

// Sidebar & Editor fields
const newPostBtn = document.getElementById('newPostBtn');
const importMdBtn = document.getElementById('importMdBtn');
const importMdInput = document.getElementById('importMdInput');
const listSearch = document.getElementById('listSearch');
const listStatus = document.getElementById('listStatus');
const sidebarPostList = document.getElementById('sidebarPostList');

const postTitle = document.getElementById('postTitle');
const postTags = document.getElementById('postTags');
const postAiModel = document.getElementById('postAiModel');
const postSlug = document.getElementById('postSlug');
const postPinned = document.getElementById('postPinned');
const postSummary = document.getElementById('postSummary');
const postCover = document.getElementById('postCover');
const uploadCoverBtn = document.getElementById('uploadCoverBtn');
const uploadCoverInput = document.getElementById('uploadCoverInput');
const mdInput = document.getElementById('mdInput');
const livePreview = document.getElementById('livePreview');
const splitBody = document.getElementById('splitBody');
const editorStatus = document.getElementById('editorStatus');

const parseFmBtn = document.getElementById('parseFmBtn');
const uploadImgBtn = document.getElementById('uploadImgBtn');
const uploadImgInput = document.getElementById('uploadImgInput');
const deletePostBtn = document.getElementById('deletePostBtn');
const saveDraftBtn = document.getElementById('saveDraftBtn');
const publishBtn = document.getElementById('publishBtn');

// Settings fields
const siteSettingsForm = document.getElementById('siteSettingsForm');
const setSiteTitle = document.getElementById('setSiteTitle');
const setHeroGreeting = document.getElementById('setHeroGreeting');
const setSiteSubtitle = document.getElementById('setSiteSubtitle');
const setAuthorName = document.getElementById('setAuthorName');
const setAuthorBio = document.getElementById('setAuthorBio');
const setAvatarUrl = document.getElementById('setAvatarUrl');
const uploadAvatarBtn = document.getElementById('uploadAvatarBtn');
const uploadAvatarInput = document.getElementById('uploadAvatarInput');
const setGithubUrl = document.getElementById('setGithubUrl');
const setEmail = document.getElementById('setEmail');
const setLogoUrl = document.getElementById('setLogoUrl');
const setFooterText = document.getElementById('setFooterText');
const setAboutMarkdown = document.getElementById('setAboutMarkdown');
const apiKeyDisplay = document.getElementById('apiKeyDisplay');
const copyApiKeyBtn = document.getElementById('copyApiKeyBtn');
const rotateApiKeyBtn = document.getElementById('rotateApiKeyBtn');
const curlSample = document.getElementById('curlSample');
const passwordForm = document.getElementById('passwordForm');
const newPasswordInput = document.getElementById('newPasswordInput');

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
  headingAnchors: false,
  autoCollapseLines: 22,
});

let allPosts = [];
let editingPostId = null;
let previewDebounce = 0;

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer = 0;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2400);
}

async function api(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

// ==================== Theme (Auto / Light / Dark) ====================

function applyThemePreference(pref, notify = false) {
  themePref = ['auto', 'light', 'dark'].includes(pref) ? pref : 'auto';
  localStorage.setItem('lmb_theme', themePref);
  const resolved = resolveTheme(themePref);
  htmlRoot.setAttribute('data-lmd-theme', resolved);
  themeToggle.textContent = themePref === 'auto' ? '◐' : themePref === 'dark' ? '☾' : '☀';
  themeToggle.title =
    themePref === 'auto'
      ? `主题：跟随系统（当前${resolved === 'dark' ? '暗黑' : '亮色'}）`
      : themePref === 'dark'
        ? '主题：暗黑'
        : '主题：亮色';
  engine.setTheme(resolved, livePreview);
  if (notify) {
    showToast(
      themePref === 'auto'
        ? '已恢复自动跟随系统主题'
        : themePref === 'dark'
          ? '已切换至暗黑主题'
          : '已切换至亮色主题'
    );
  }
}

applyThemePreference(themePref, false);
systemDarkMq.addEventListener('change', () => {
  if (themePref === 'auto') applyThemePreference('auto', false);
});
themeToggle.addEventListener('click', () => {
  const sysTheme = systemDarkMq.matches ? 'dark' : 'light';
  const oppTheme = sysTheme === 'dark' ? 'light' : 'dark';
  const next = themePref === 'auto' ? oppTheme : themePref === oppTheme ? sysTheme : 'auto';
  applyThemePreference(next, true);
});

// ==================== Auth ====================

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.hidden = true;
  try {
    await api('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: loginPassword.value }),
    });
    loginPassword.value = '';
    await enterStudio();
  } catch (err) {
    loginError.textContent = err.message || '登录失败';
    loginError.hidden = false;
  }
});

logoutBtn.addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  studioShell.hidden = true;
  loginScreen.hidden = false;
});

// ==================== Studio Navigation ====================

document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-tab');
    document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('is-active', b === btn));
    editorView.hidden = tab !== 'editor';
    settingsView.hidden = tab !== 'settings';
  });
});

document.querySelectorAll('[data-layout]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const layout = btn.getAttribute('data-layout');
    document.querySelectorAll('[data-layout]').forEach((b) => b.classList.toggle('is-active', b === btn));
    splitBody.setAttribute('data-layout', layout);
    if (layout !== 'write') renderLivePreview();
  });
});

// ==================== Posts Sidebar ====================

async function loadPostsList() {
  const { posts } = await api('/api/posts?status=all&limit=200');
  allPosts = posts || [];
  renderSidebarList();
}

function renderSidebarList() {
  const q = listSearch.value.trim().toLowerCase();
  const status = listStatus.value;

  const filtered = allPosts.filter((p) => {
    if (status !== 'all' && p.status !== status) return false;
    if (q) {
      const hay = `${p.title} ${(p.tags || []).join(' ')} ${p.ai_model || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    sidebarPostList.innerHTML = '<div style="padding:24px 10px;text-align:center;font-size:0.8rem;color:var(--lmd-ink-faint)">暂无匹配笔记</div>';
    return;
  }

  sidebarPostList.innerHTML = filtered
    .map(
      (p) => `
      <button type="button" class="side-post-item${p.id === editingPostId ? ' is-active' : ''}" data-post-id="${p.id}">
        <div class="side-post-title">${p.pinned ? '📌 ' : ''}${escapeHtml(p.title)}</div>
        <div class="side-post-meta">
          <span class="status-dot ${p.status === 'published' ? 'is-pub' : 'is-draft'}"></span>
          <span>${p.status === 'published' ? '已发布' : '草稿'}</span>
          <span>·</span>
          <span>${(p.updated_at || '').slice(0, 10)}</span>
        </div>
      </button>`
    )
    .join('');

  sidebarPostList.querySelectorAll('.side-post-item').forEach((btn) => {
    btn.addEventListener('click', () => openPostForEdit(Number(btn.getAttribute('data-post-id'))));
  });
}

listSearch.addEventListener('input', renderSidebarList);
listStatus.addEventListener('change', renderSidebarList);

// ==================== Editor Operations ====================

function resetEditor() {
  editingPostId = null;
  postTitle.value = '';
  postTags.value = '';
  postAiModel.value = 'AI 协作';
  postSlug.value = '';
  postPinned.checked = false;
  postSummary.value = '';
  postCover.value = '';
  mdInput.value = '';
  deletePostBtn.hidden = true;
  editorStatus.textContent = '新笔记';
  renderSidebarList();
  renderLivePreview();
}

async function openPostForEdit(id) {
  try {
    const post = await api(`/api/posts/${id}?edit=1`);
    editingPostId = post.id;
    postTitle.value = post.title || '';
    postTags.value = (post.tags || []).join(', ');
    postAiModel.value = post.ai_model || 'AI 协作';
    postSlug.value = post.slug || '';
    postPinned.checked = Boolean(post.pinned);
    postSummary.value = post.summary || '';
    postCover.value = post.cover_image || '';
    mdInput.value = post.content || '';
    deletePostBtn.hidden = false;
    editorStatus.textContent = `${post.status === 'published' ? '已发布' : '草稿'} · #${post.id}`;
    renderSidebarList();
    renderLivePreview();
  } catch (err) {
    showToast(`加载失败：${err.message}`);
  }
}

async function renderLivePreview() {
  const md = mdInput.value || '_在左侧输入或粘贴 AI 生成的 Markdown，右侧将使用 LuminaMD 实时排版预览…_';
  await engine.mount(livePreview, md);
}

mdInput.addEventListener('input', () => {
  clearTimeout(previewDebounce);
  previewDebounce = setTimeout(renderLivePreview, 130);
});

newPostBtn.addEventListener('click', resetEditor);

// Frontmatter Parser for pasted AI Markdown
function parseFrontmatterInEditor() {
  const text = mdInput.value.replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) {
    // Fallback: extract leading H1 as title if title is empty
    const h1 = text.match(/^#\s+(.+)$/m);
    if (h1 && !postTitle.value.trim()) {
      postTitle.value = h1[1].replace(/::badge\[[^\]]+\](?:\{[^}]*\})?/g, '').trim();
      showToast('已自动提取首个一级标题');
    } else {
      showToast('未检测到 --- YAML Frontmatter 块');
    }
    return;
  }

  const lines = m[1].split('\n');
  for (const line of lines) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const k = line.slice(0, idx).trim().toLowerCase();
    const v = line.slice(idx + 1).trim();
    if (k === 'title') postTitle.value = v.replace(/^['"]|['"]$/g, '');
    else if (k === 'summary' || k === 'description') postSummary.value = v.replace(/^['"]|['"]$/g, '');
    else if (k === 'slug') postSlug.value = v.replace(/^['"]|['"]$/g, '');
    else if (k === 'ai_model' || k === 'model') postAiModel.value = v.replace(/^['"]|['"]$/g, '');
    else if (k === 'cover' || k === 'cover_image') postCover.value = v.replace(/^['"]|['"]$/g, '');
    else if (k === 'tags') {
      postTags.value = v.replace(/^\[|\]$/g, '').replace(/['"]/g, '').trim();
    }
  }
  mdInput.value = text.slice(m[0].length).replace(/^\n+/, '');
  renderLivePreview();
  showToast('已解析 YAML Frontmatter 并填充元信息');
}

parseFmBtn.addEventListener('click', parseFrontmatterInEditor);

// Import local .md file
importMdBtn.addEventListener('click', () => importMdInput.click());
importMdInput.addEventListener('change', async () => {
  const file = importMdInput.files?.[0];
  if (!file) return;
  const text = await file.text();
  resetEditor();
  mdInput.value = text;
  if (/^---\r?\n/.test(text)) {
    parseFrontmatterInEditor();
  } else {
    postTitle.value = file.name.replace(/\.(md|markdown|txt)$/i, '');
    renderLivePreview();
  }
  importMdInput.value = '';
  showToast(`已导入 ${file.name}`);
});

// Save / Publish
async function savePost(status) {
  const title = postTitle.value.trim();
  const content = mdInput.value;
  if (!title && !content.trim()) {
    showToast('请至少填写标题或正文内容');
    return;
  }

  const payload = {
    title: title || '未命名技术笔记',
    content,
    summary: postSummary.value.trim(),
    cover_image: postCover.value.trim(),
    tags: postTags.value,
    ai_model: postAiModel.value.trim() || 'AI 协作',
    slug: postSlug.value.trim(),
    pinned: postPinned.checked,
    status,
  };

  try {
    let saved;
    if (editingPostId) {
      saved = await api(`/api/posts/${editingPostId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } else {
      saved = await api('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      editingPostId = saved.id;
    }

    postTitle.value = saved.title;
    postSlug.value = saved.slug;
    postSummary.value = saved.summary;
    deletePostBtn.hidden = false;
    editorStatus.textContent = `${saved.status === 'published' ? '已发布' : '草稿'} · 已保存`;
    await loadPostsList();
    showToast(status === 'published' ? '笔记已发布上线 ✓' : '草稿已保存');
  } catch (err) {
    showToast(`保存失败：${err.message}`);
  }
}

saveDraftBtn.addEventListener('click', () => savePost('draft'));
publishBtn.addEventListener('click', () => savePost('published'));

deletePostBtn.addEventListener('click', async () => {
  if (!editingPostId) return;
  if (!confirm('确定要永久删除这篇笔记吗？')) return;
  try {
    await api(`/api/posts/${editingPostId}`, { method: 'DELETE' });
    resetEditor();
    await loadPostsList();
    showToast('笔记已删除');
  } catch (err) {
    showToast(`删除失败：${err.message}`);
  }
});

// Ctrl/Cmd + S quick save
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && !editorView.hidden && !studioShell.hidden) {
    e.preventDefault();
    savePost('published');
  }
});

// ==================== Image Upload (Button, Paste, Drag & Drop) ====================

function insertAtCursor(textarea, text) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const before = textarea.value.slice(0, start);
  const after = textarea.value.slice(end);
  textarea.value = before + text + after;
  const nextPos = start + text.length;
  textarea.selectionStart = nextPos;
  textarea.selectionEnd = nextPos;
  textarea.focus();
  renderLivePreview();
}

async function uploadImageFile(file) {
  if (!file) return;
  showToast('正在上传图片…');
  try {
    const res = await api('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    const alt = (file.name || '配图').replace(/\.[^.]+$/, '');
    insertAtCursor(mdInput, `\n![${alt}](${res.url})\n`);
    showToast('图片上传成功 ✓');
  } catch (err) {
    showToast(`上传失败：${err.message}`);
  }
}

uploadImgBtn.addEventListener('click', () => uploadImgInput.click());
uploadImgInput.addEventListener('change', () => {
  const file = uploadImgInput.files?.[0];
  if (file) uploadImageFile(file);
  uploadImgInput.value = '';
});

async function uploadSingleImageToInput(file, targetInput, label) {
  if (!file) return;
  showToast(`正在上传${label}…`);
  try {
    const res = await api('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    targetInput.value = res.url;
    showToast(`${label}上传成功 ✓`);
  } catch (err) {
    showToast(`上传失败：${err.message}`);
  }
}

uploadCoverBtn.addEventListener('click', () => uploadCoverInput.click());
uploadCoverInput.addEventListener('change', () => {
  const file = uploadCoverInput.files?.[0];
  if (file) uploadSingleImageToInput(file, postCover, '封面图');
  uploadCoverInput.value = '';
});

uploadAvatarBtn.addEventListener('click', () => uploadAvatarInput.click());
uploadAvatarInput.addEventListener('change', () => {
  const file = uploadAvatarInput.files?.[0];
  if (file) uploadSingleImageToInput(file, setAvatarUrl, '头像');
  uploadAvatarInput.value = '';
});

mdInput.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      e.preventDefault();
      uploadImageFile(item.getAsFile());
      return;
    }
  }
});

mdInput.addEventListener('dragover', (e) => e.preventDefault());
mdInput.addEventListener('drop', (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (file && file.type.startsWith('image/')) {
    e.preventDefault();
    uploadImageFile(file);
  }
});

// ==================== Settings & AI API Key ====================

function updateCurlSample(apiKey) {
  const origin = location.origin;
  curlSample.textContent = `curl -X POST ${origin}/api/posts \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${apiKey}" \\
  -d '{
    "ai_model": "Gemini 3",
    "status": "published",
    "markdown": "---\\ntitle: AI 自动发布的笔记\\ntags: [AI 工程, LLM]\\n---\\n\\n# 正文标题\\n\\n支持全部 **LuminaMD** 扩展语法！"
  }'`;
}

async function loadAdminSettings() {
  const data = await api('/api/settings?admin=1');
  studioSiteTitle.textContent = data.site_title || 'Lumina Notes';
  setSiteTitle.value = data.site_title || '';
  setHeroGreeting.value = data.hero_greeting || '';
  setSiteSubtitle.value = data.site_subtitle || '';
  setAuthorName.value = data.author_name || '';
  setAuthorBio.value = data.author_bio || '';
  setAvatarUrl.value = data.avatar_url || '';
  setGithubUrl.value = data.github_url || '';
  setEmail.value = data.email || '';
  setLogoUrl.value = data.logo_url || '';
  setFooterText.value = data.footer_text || '';
  setAboutMarkdown.value = data.about_markdown || '';
  if (studioSiteLogo && data.logo_url && /^(?:\/|https?:\/\/)/i.test(data.logo_url)) {
    studioSiteLogo.src = data.logo_url;
  }
  apiKeyDisplay.textContent = data.api_key || '';
  defaultPwBanner.hidden = !data.is_default_password;
  updateCurlSample(data.api_key || 'YOUR_API_KEY');
}

siteSettingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const updated = await api('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        site_title: setSiteTitle.value,
        hero_greeting: setHeroGreeting.value,
        site_subtitle: setSiteSubtitle.value,
        author_name: setAuthorName.value,
        author_bio: setAuthorBio.value,
        avatar_url: setAvatarUrl.value.trim(),
        github_url: setGithubUrl.value,
        email: setEmail.value.trim(),
        logo_url: setLogoUrl.value.trim() || '/static/logo.svg',
        footer_text: setFooterText.value,
        about_markdown: setAboutMarkdown.value,
      }),
    });
    studioSiteTitle.textContent = updated.site_title;
    if (studioSiteLogo && updated.logo_url && /^(?:\/|https?:\/\/)/i.test(updated.logo_url)) {
      studioSiteLogo.src = updated.logo_url;
    }
    showToast('站点设置已保存 ✓');
  } catch (err) {
    showToast(`保存失败：${err.message}`);
  }
});

copyApiKeyBtn.addEventListener('click', async () => {
  const key = apiKeyDisplay.textContent.trim();
  await navigator.clipboard?.writeText(key);
  showToast('API Key 已复制');
});

rotateApiKeyBtn.addEventListener('click', async () => {
  if (!confirm('重置后旧 API Key 将立刻失效，确定继续吗？')) return;
  try {
    const { api_key } = await api('/api/settings/rotate-key', { method: 'POST' });
    apiKeyDisplay.textContent = api_key;
    updateCurlSample(api_key);
    showToast('已生成新的 API Key');
  } catch (err) {
    showToast(`重置失败：${err.message}`);
  }
});

passwordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/settings/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ new_password: newPasswordInput.value }),
    });
    newPasswordInput.value = '';
    defaultPwBanner.hidden = true;
    showToast('管理员密码已更新 ✓');
  } catch (err) {
    showToast(`修改失败：${err.message}`);
  }
});

// ==================== Bootstrap ====================

async function enterStudio() {
  loginScreen.hidden = true;
  studioShell.hidden = false;
  await Promise.all([loadAdminSettings(), loadPostsList()]);

  const params = new URLSearchParams(location.search);
  const editId = params.get('edit');
  if (editId && /^\d+$/.test(editId)) {
    await openPostForEdit(Number(editId));
  } else if (allPosts.length) {
    await openPostForEdit(allPosts[0].id);
  } else {
    resetEditor();
  }
}

async function init() {
  try {
    const { authenticated } = await api('/api/auth/me');
    if (authenticated) {
      await enterStudio();
    } else {
      loginScreen.hidden = false;
      studioShell.hidden = true;
      loginPassword.focus();
    }
  } catch {
    loginScreen.hidden = false;
  }
}

init();
