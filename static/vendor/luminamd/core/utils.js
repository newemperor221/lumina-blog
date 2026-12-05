/**
 * LuminaMD Core Utilities
 * HTML escaping, URL sanitization, CJK-friendly slugification, hashing, and optical spacing.
 */

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

export function escapeAttr(str = '') {
  return escapeHtml(str).replace(/`/g, '&#96;');
}

/**
 * Sanitize URLs using a strict protocol allowlist to prevent javascript:/vbscript:/data: XSS.
 * - Links (`allowDataImage: false`): only http:, https:, mailto:, tel:, #anchors, and relative paths.
 * - Images (`allowDataImage: true`): additionally allows safe `data:image/*` payloads.
 */
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml)(?:;(?:charset=[a-z0-9-]+|utf-?8))?(?:;base64)?,/i;
const SAFE_LINK_SCHEME_RE = /^(?:https?|mailto|tel):/i;
const HAS_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

export function sanitizeUrl(url = '', { allowDataImage = false } = {}) {
  const trimmed = String(url).trim();
  if (!trimmed) return '';

  // Strip ASCII control chars & whitespace when inspecting scheme to block obfuscated `java\tscript:`
  const normalized = trimmed.replace(/[\u0000-\u001F\u007F-\u009F\s]+/g, '');

  // Relative URLs, root-relative paths, hash fragments, and query strings (no scheme before /, ?, #)
  if (
    normalized.startsWith('#') ||
    normalized.startsWith('/') ||
    normalized.startsWith('./') ||
    normalized.startsWith('../') ||
    normalized.startsWith('?')
  ) {
    // Disallow protocol-relative URLs with control chars? Keep standard `//example.com` safe if needed
    return trimmed;
  }

  // Check if a URI scheme exists before the first `/`, `?`, or `#`
  const firstDelimiter = normalized.search(/[/?#]/);
  const schemeProbe = firstDelimiter === -1 ? normalized : normalized.slice(0, firstDelimiter);

  if (!HAS_SCHEME_RE.test(schemeProbe)) {
    return trimmed;
  }

  if (SAFE_LINK_SCHEME_RE.test(normalized)) {
    return trimmed;
  }

  if (allowDataImage && SAFE_DATA_IMAGE_RE.test(normalized)) {
    return trimmed;
  }

  return '#unsafe-url';
}

/**
 * CJK-friendly heading slug generator with deduplication support.
 */
export function createSlugger() {
  const counts = new Map();
  return function slugify(text = '') {
    const plain = String(text)
      .replace(/<[^>]+>/g, '')
      .replace(/[`*_~[\]()]/g, '')
      .trim()
      .toLowerCase();

    let base = plain
      .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
      .replace(/[\s_]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (!base) base = 'section';

    const count = counts.get(base) || 0;
    counts.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}

/**
 * Fast FNV-1a 32-bit string hash for zero-flicker streaming block memoization.
 */
export function hashString(str = '') {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * Subtle CJK-Latin optical spacing (Pangu-style) applied safely to plain text runs.
 * Inserts a thin hair-space feel or standard space between Hanzi and Latin/digits.
 */
const CJK_RANGE = '\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff';
const CJK_TO_LATIN = new RegExp(`([${CJK_RANGE}])([A-Za-z0-9])`, 'g');
const LATIN_TO_CJK = new RegExp(`([A-Za-z0-9%])([${CJK_RANGE}])`, 'g');

export function applyCjkSpacing(text = '') {
  if (!text) return '';
  return text
    .replace(CJK_TO_LATIN, '$1\u2006$2')
    .replace(LATIN_TO_CJK, '$1\u2006$2');
}

/**
 * Parse a fenced code block info string such as:
 *   ts title="src/engine.ts" {2,4-6} showLineNumbers collapsed
 *   python:demo.py {1}
 */
export function parseCodeMeta(info = '') {
  const raw = String(info).trim();
  if (!raw) {
    return {
      lang: 'text',
      title: '',
      highlightLines: new Set(),
      showLineNumbers: true,
      collapsed: false,
      rawMeta: '',
    };
  }

  let lang = 'text';
  let title = '';
  let collapsed = false;
  let showLineNumbers = true;
  const highlightLines = new Set();

  // Extract first token (lang or lang:filename)
  const firstSpace = raw.search(/\s/);
  const firstToken = firstSpace === -1 ? raw : raw.slice(0, firstSpace);
  const rest = firstSpace === -1 ? '' : raw.slice(firstSpace + 1);

  if (firstToken.includes(':')) {
    const [l, ...t] = firstToken.split(':');
    lang = (l || 'text').toLowerCase();
    title = t.join(':').trim();
  } else {
    lang = firstToken.toLowerCase();
  }

  // Extract title="..." or filename="..."
  const titleMatch = rest.match(/(?:title|filename)=["']([^"']+)["']/i);
  if (titleMatch) {
    title = titleMatch[1];
  }

  // Extract line highlights {1,3-5} with strict bounds to prevent DoS on ranges like {1-999999999}
  const MAX_HIGHLIGHT_LINES = 2000;
  const MAX_LINE_NUM = 100000;
  const rangeMatch = rest.match(/\{([0-9,\s-]+)\}/);
  if (rangeMatch) {
    const parts = rangeMatch[1].split(',');
    for (const part of parts) {
      if (highlightLines.size >= MAX_HIGHLIGHT_LINES) break;
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (trimmed.includes('-')) {
        const [startStr, endStr] = trimmed.split('-');
        const start = parseInt(startStr, 10);
        const end = parseInt(endStr, 10);
        if (!Number.isNaN(start) && !Number.isNaN(end)) {
          const lo = Math.max(1, Math.min(start, end));
          const hi = Math.min(MAX_LINE_NUM, Math.max(start, end), lo + MAX_HIGHLIGHT_LINES - highlightLines.size);
          for (let n = lo; n <= hi; n++) {
            highlightLines.add(n);
          }
        }
      } else {
        const num = parseInt(trimmed, 10);
        if (!Number.isNaN(num) && num >= 1 && num <= MAX_LINE_NUM) highlightLines.add(num);
      }
    }
  }

  if (/\bnoLineNumbers\b/i.test(rest)) {
    showLineNumbers = false;
  }
  if (/\bcollapsed\b/i.test(rest)) {
    collapsed = true;
  }

  return {
    lang,
    title,
    highlightLines,
    showLineNumbers,
    collapsed,
    rawMeta: rest,
  };
}

/**
 * Normalize line endings to \n.
 */
export function normalizeNewlines(str = '') {
  return String(str).replace(/\r\n?/g, '\n');
}

/**
 * Strip HTML tags to extract clean plain text (e.g. for TOC labels).
 */
export function stripHtml(html = '') {
  return String(html)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}
