/**
 * LuminaMD Core Markdown Parser & Renderer
 *
 * Full-featured GFM + Extended Modern Tech-Doc Markdown engine:
 * - Headings with CJK-friendly unique slugs & hover copy anchors
 * - Deluxe code blocks (line numbers, highlights, diff, copy, wrap, auto-collapse)
 * - Mermaid diagrams & KaTeX math blocks (with streaming-safe states)
 * - GitHub Alerts & custom Callout containers (:::info / :::tip / :::warning / :::danger / :::success)
 * - Interactive Tabs (::::tabs + @tab / ===) with group sync
 * - Animated Collapsible Details cards (:::details)
 * - GFM Tables with alignment & responsive wrapper
 * - Nested Lists & Task Lists with automatic completion progress bar
 * - Footnote references with hover/click popover payloads
 * - Inline extras: ==mark==, ++ins++, ~~del~~, ^sup^, ~sub~, [[Kbd]], ::badge[text]{type=info}, ::progress[80%]
 * - Image figures with caption, optional dimension syntax, and Lightbox support
 */

import {
  applyCjkSpacing,
  createSlugger,
  escapeAttr,
  escapeHtml,
  normalizeNewlines,
  parseCodeMeta,
  sanitizeUrl,
  stripHtml,
} from './utils.js';
import { highlightCodeBlock } from './highlighter.js';

const CALLOUT_META = {
  note: {
    label: 'Note',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  },
  info: {
    label: 'Info',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  },
  tip: {
    label: 'Tip',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>',
  },
  important: {
    label: 'Important',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>',
  },
  warning: {
    label: 'Warning',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  },
  caution: {
    label: 'Caution',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
  },
  danger: {
    label: 'Danger',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
  },
  success: {
    label: 'Success',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  },
};

const COPY_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';

const CHECK_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

const WRAP_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><path d="M3 12h15a3 3 0 1 1 0 6h-4"/><polyline points="16 16 14 18 16 20"/><line x1="3" y1="18" x2="10" y2="18"/></svg>';

const CHEVRON_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';

const EXPAND_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';

const CODE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>';

const DOWNLOAD_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';

const ANCHOR_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';

/**
 * Create a fresh parsing environment (shared across passes or streaming blocks).
 */
export function createParseContext(options = {}) {
  return {
    options: {
      cjkSpacing: true,
      taskProgress: true,
      headingAnchors: true,
      autoCollapseLines: 22,
      allowSafeHtml: true,
      externalLinkTarget: '_blank',
      highlight: null,
      appendFootnotes: true,
      ...options,
    },
    slugify: createSlugger(),
    refs: new Map(), // link ref id (lowercase) -> { url, title }
    footnotes: new Map(), // footnote id -> raw markdown text
    footnoteOrder: [], // ordered list of cited footnote ids
    footnoteIndexMap: new Map(), // footnote id -> 1-based number
    resolvingFootnotes: new Set(), // cycle guard for self/mutually-referencing footnotes
    headings: [], // { id, text, level }
    tabGroupSeq: 0,
  };
}

/**
 * Pass 1: Collect link reference definitions and footnote definitions outside fenced code blocks.
 */
export function extractDefinitions(source, ctx) {
  const lines = normalizeNewlines(source).split('\n');
  const kept = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Track fenced code blocks so we don't strip definitions inside code
    const fenceMatch = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen && /^\s*$/.test(line.slice(fenceMatch[0].length))) {
        inFence = false;
      }
      kept.push(line);
      i += 1;
      continue;
    }

    if (inFence) {
      kept.push(line);
      i += 1;
      continue;
    }

    // Footnote definition: [^id]: text (supports indented continuation lines)
    const fnMatch = line.match(/^\[\^([^\]]+)\]:[ \t]*(.*)$/);
    if (fnMatch) {
      const id = fnMatch[1].trim();
      const bodyLines = [fnMatch[2]];
      i += 1;
      while (i < lines.length) {
        if (/^(?: {2,}|\t)/.test(lines[i])) {
          bodyLines.push(lines[i].replace(/^(?: {2,4}|\t)/, ''));
          i += 1;
        } else if (lines[i].trim() === '' && i + 1 < lines.length && /^(?: {2,}|\t)/.test(lines[i + 1])) {
          bodyLines.push('');
          i += 1;
        } else {
          break;
        }
      }
      ctx.footnotes.set(id, bodyLines.join('\n').trim());
      continue;
    }

    // Link reference definition: [id]: <url> "optional title"
    const refMatch = line.match(/^[ ]{0,3}\[([^\]]+)\]:[ \t]*<?([^\s>]+)>?(?:[ \t]+(?:"([^"]*)"|'([^']*)'|\(([^)]*)\)))?[ \t]*$/);
    if (refMatch && !refMatch[1].startsWith('^')) {
      const id = refMatch[1].trim().toLowerCase();
      const url = refMatch[2].trim();
      const title = refMatch[3] || refMatch[4] || refMatch[5] || '';
      ctx.refs.set(id, { url, title });
      i += 1;
      continue;
    }

    kept.push(line);
    i += 1;
  }

  return kept.join('\n');
}

/**
 * Parse inline key-value attributes like `{type=success label="Core"}`.
 */
function parseAttrString(str = '') {
  const attrs = {};
  const re = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s}]+))/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return attrs;
}

/**
 * Parse image dimension hint inside alt text: `![Diagram =560x](url)` or `![Photo =400x240](url)`.
 */
function parseImageAlt(rawAlt = '') {
  const dimMatch = rawAlt.match(/\s+=(\d*)x(\d*)\s*$/);
  if (!dimMatch) {
    return { alt: rawAlt.trim(), width: '', height: '' };
  }
  return {
    alt: rawAlt.slice(0, dimMatch.index).trim(),
    width: dimMatch[1] || '',
    height: dimMatch[2] || '',
  };
}

/**
 * Render an inline image or standalone figure.
 */
function renderImageTag(rawAlt, rawUrl, rawTitle = '', standalone = false) {
  const { alt, width, height } = parseImageAlt(rawAlt);
  const safeUrl = sanitizeUrl(rawUrl, { allowDataImage: true });
  const caption = rawTitle || alt;
  const dimAttrs = [
    width ? `width="${escapeAttr(width)}"` : '',
    height ? `height="${escapeAttr(height)}"` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const img = `<img class="lmd-img" src="${escapeAttr(safeUrl)}" alt="${escapeAttr(alt)}"${
    rawTitle ? ` title="${escapeAttr(rawTitle)}"` : ''
  }${dimAttrs ? ` ${dimAttrs}` : ''} loading="lazy" data-lightbox="true" />`;

  if (!standalone) return img;

  const captionHtml = caption
    ? `<figcaption class="lmd-figcaption">${escapeHtml(caption)}</figcaption>`
    : '';
  return `<figure class="lmd-figure">${img}${captionHtml}</figure>`;
}

/**
 * Linear O(n) parser for a single `[label](url "title")` or `![alt](url "title")` at position `start`.
 * Supports balanced nested parentheses in URLs and `<angle-bracket>` destinations without ReDoS.
 */
function parseLinkOrImageAt(str, start) {
  const isImage = str[start] === '!';
  const openBracket = isImage ? start + 1 : start;
  if (str[openBracket] !== '[') return null;

  // Find matching closing `]` allowing nested `[...]` (e.g. `[![img](a.png)](link)`)
  let bracketDepth = 1;
  let i = openBracket + 1;
  while (i < str.length && bracketDepth > 0) {
    const ch = str[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth -= 1;
    i += 1;
  }
  if (bracketDepth !== 0) return null;

  const closeBracket = i - 1;
  const label = str.slice(openBracket + 1, closeBracket);
  if (!isImage && !label) return null;
  if (str[closeBracket + 1] !== '(') return null;

  // Parse destination inside `(...)`
  let p = closeBracket + 2;
  while (p < str.length && (str[p] === ' ' || str[p] === '\t')) p += 1;
  if (p >= str.length) return null;

  let url = '';
  if (str[p] === '<') {
    const closeAngle = str.indexOf('>', p + 1);
    if (closeAngle === -1 || str.slice(p + 1, closeAngle).includes('\n')) return null;
    url = str.slice(p + 1, closeAngle);
    p = closeAngle + 1;
  } else {
    const urlStart = p;
    let parenDepth = 0;
    while (p < str.length) {
      const ch = str[p];
      if (ch === '\\' && p + 1 < str.length) {
        p += 2;
        continue;
      }
      if (ch === '\n' || ch === ' ' || ch === '\t') break;
      if (ch === '(') {
        parenDepth += 1;
      } else if (ch === ')') {
        if (parenDepth === 0) break;
        parenDepth -= 1;
      }
      p += 1;
    }
    if (parenDepth !== 0) return null;
    url = str.slice(urlStart, p);
  }

  if (!url) return null;

  // Optional whitespace + `"title"` or `'title'`
  while (p < str.length && (str[p] === ' ' || str[p] === '\t')) p += 1;
  let title = '';
  if (str[p] === '"' || str[p] === "'") {
    const quote = str[p];
    const titleStart = p + 1;
    p += 1;
    while (p < str.length && str[p] !== quote) {
      if (str[p] === '\\') p += 2;
      else p += 1;
    }
    if (p >= str.length) return null;
    title = str.slice(titleStart, p);
    p += 1;
    while (p < str.length && (str[p] === ' ' || str[p] === '\t')) p += 1;
  }

  if (str[p] !== ')') return null;
  return { isImage, label, url, title, end: p + 1 };
}

/**
 * Scan a string linearly and replace all Markdown images & inline links via `onMatch`.
 */
function scanInlineLinksAndImages(str, onMatch) {
  let out = '';
  let i = 0;
  while (i < str.length) {
    if ((str[i] === '!' && str[i + 1] === '[') || str[i] === '[') {
      const parsed = parseLinkOrImageAt(str, i);
      if (parsed) {
        out += onMatch(parsed);
        i = parsed.end;
        continue;
      }
    }
    out += str[i];
    i += 1;
  }
  return out;
}

/**
 * Check if an entire trimmed paragraph is a single standalone Markdown image.
 */
function parseStandaloneImage(trimmedPara) {
  if (!trimmedPara.startsWith('![')) return null;
  const parsed = parseLinkOrImageAt(trimmedPara, 0);
  if (parsed && parsed.isImage && parsed.end === trimmedPara.length) {
    return parsed;
  }
  return null;
}

/**
 * Inline Markdown parser using placeholder token protection so code spans, math, and HTML
 * are never mangled by formatting passes or CJK optical spacing.
 */
export function parseInline(text, ctx) {
  if (!text) return '';
  const tokens = [];
  const stash = (html) => {
    const id = `\uE000LMD${tokens.length}\uE001`;
    tokens.push(html);
    return id;
  };

  let s = String(text);

  // 1. Protect inline code spans (CommonMark exact-length backtick run matching: `` `code` `` & ```` ```ts ````)
  {
    let out = '';
    let i = 0;
    while (i < s.length) {
      if (s[i] === '`') {
        let runEnd = i;
        while (runEnd < s.length && s[runEnd] === '`') runEnd += 1;
        const tickLen = runEnd - i;
        // Find matching closing run of EXACTLY tickLen backticks
        let j = runEnd;
        let matchStart = -1;
        while (j < s.length) {
          if (s[j] === '`') {
            let closeEnd = j;
            while (closeEnd < s.length && s[closeEnd] === '`') closeEnd += 1;
            if (closeEnd - j === tickLen) {
              matchStart = j;
              break;
            }
            j = closeEnd;
          } else {
            j += 1;
          }
        }
        if (matchStart !== -1) {
          let code = s.slice(runEnd, matchStart);
          if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && /[^ ]/.test(code)) {
            code = code.slice(1, -1);
          }
          out += stash(`<code class="lmd-inline-code">${escapeHtml(code)}</code>`);
          i = matchStart + tickLen;
          continue;
        }
        out += s.slice(i, runEnd);
        i = runEnd;
        continue;
      }
      out += s[i];
      i += 1;
    }
    s = out;
  }

  // 2. Protect inline math $...$ (strict boundary rules so "$100 and $200" stays currency)
  s = s.replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g, (match, prefix, expr) => {
    // Reject if looks like currency or empty
    if (!expr.trim()) return match;
    return (
      prefix +
      stash(
        `<span class="lmd-math lmd-math-inline" data-math-raw="${escapeAttr(expr.trim())}">${escapeHtml(expr.trim())}</span>`
      )
    );
  });

  // 3. Protect escaped punctuation (\*, \$, \[, etc.)
  s = s.replace(/\\([\\`*_{}[\]()#+\-.!~=$^|<>])/g, (_, ch) => stash(escapeHtml(ch)));

  // 4. Protect safe inline HTML tags if allowed
  if (ctx.options.allowSafeHtml) {
    s = s.replace(/<br\s*\/?>/gi, () => stash('<br />'));
    s = s.replace(/<kbd>([\s\S]*?)<\/kbd>/gi, (_, inner) =>
      stash(`<kbd class="lmd-kbd">${escapeHtml(inner.trim())}</kbd>`)
    );
    s = s.replace(/<(sup|sub|mark|ins|del|abbr)>([\s\S]*?)<\/\1>/gi, (_, tag, inner) =>
      stash(`<${tag.toLowerCase()}>${escapeHtml(inner)}</${tag.toLowerCase()}>`)
    );
  }

  // 5. Inline badges: ::badge[Stable]{type=success}
  s = s.replace(/::badge\[([^\]]+)\](?:\{([^}]*)\})?/g, (_, label, attrStr = '') => {
    const attrs = parseAttrString(attrStr);
    const type = ['accent', 'info', 'success', 'warning', 'danger', 'neutral'].includes(attrs.type)
      ? attrs.type
      : 'accent';
    return stash(`<span class="lmd-badge lmd-badge-${type}">${escapeHtml(label.trim())}</span>`);
  });

  // 6. Keyboard keycaps: [[Ctrl]] or [[⌘ K]]
  s = s.replace(/\[\[([^\[\]\n]+)\]\]/g, (_, key) =>
    stash(`<kbd class="lmd-kbd">${escapeHtml(key.trim())}</kbd>`)
  );

  // 7. Footnote references: [^id] (with cycle detection guard)
  s = s.replace(/\[\^([^\]]+)\]/g, (match, rawId) => {
    const id = rawId.trim();
    if (!ctx.footnotes.has(id)) return match;
    if (ctx.resolvingFootnotes.has(id)) {
      return stash(`<span class="lmd-fn-cycle">[↑${escapeHtml(id)}]</span>`);
    }
    let num = ctx.footnoteIndexMap.get(id);
    if (!num) {
      ctx.footnoteOrder.push(id);
      num = ctx.footnoteOrder.length;
      ctx.footnoteIndexMap.set(id, num);
    }
    const fnRaw = ctx.footnotes.get(id) || '';
    ctx.resolvingFootnotes.add(id);
    let fnRendered = '';
    try {
      fnRendered = parseInline(fnRaw, ctx);
    } finally {
      ctx.resolvingFootnotes.delete(id);
    }
    return stash(
      `<sup class="lmd-fn-ref" id="lmd-fnref-${escapeAttr(id)}"><button type="button" class="lmd-fn-trigger" data-fn-id="${escapeAttr(id)}" data-fn-num="${num}" data-fn-html="${escapeAttr(fnRendered)}" aria-label="Footnote ${num}">${num}</button></sup>`
    );
  });

  // 8 & 9. Linear O(n) scanner for Images `![alt](url "title")` and Inline Links `[text](url "title")`
  // Supports arbitrary balanced nested parentheses & `<url>` without ReDoS backtracking.
  s = scanInlineLinksAndImages(s, ({ isImage, label, url, title }) => {
    if (isImage) {
      return stash(renderImageTag(label, url, title, false));
    }
    const safeUrl = sanitizeUrl(url, { allowDataImage: false });
    const isExternal = /^https?:\/\//i.test(safeUrl);
    const targetAttr =
      isExternal && ctx.options.externalLinkTarget
        ? ` target="${escapeAttr(ctx.options.externalLinkTarget)}" rel="noopener noreferrer"`
        : '';
    const titleAttr = title ? ` title="${escapeAttr(title)}"` : '';
    const extIcon = isExternal
      ? '<span class="lmd-ext-icon" aria-hidden="true">↗</span>'
      : '';
    const innerHtml = parseInline(label, ctx);
    return stash(
      `<a class="lmd-link${isExternal ? ' is-external' : ''}" href="${escapeAttr(safeUrl)}"${titleAttr}${targetAttr}>${innerHtml}${extIcon}</a>`
    );
  });

  // 10. Reference links: [text][ref] or [ref][]
  s = s.replace(/\[([^\]]+)\]\[([^\]]*)\]/g, (match, label, refKey) => {
    const lookup = (refKey || label).trim().toLowerCase();
    const def = ctx.refs.get(lookup);
    if (!def) return match;
    const safeUrl = sanitizeUrl(def.url);
    const isExternal = /^https?:\/\//i.test(safeUrl);
    const targetAttr =
      isExternal && ctx.options.externalLinkTarget
        ? ` target="${escapeAttr(ctx.options.externalLinkTarget)}" rel="noopener noreferrer"`
        : '';
    const titleAttr = def.title ? ` title="${escapeAttr(def.title)}"` : '';
    const innerHtml = parseInline(label, ctx);
    return stash(
      `<a class="lmd-link${isExternal ? ' is-external' : ''}" href="${escapeAttr(safeUrl)}"${titleAttr}${targetAttr}>${innerHtml}</a>`
    );
  });

  // 11. Autolinks: <https://...> or bare https://...
  s = s.replace(/<(https?:\/\/[^\s>]+)>/g, (_, url) => {
    const safeUrl = sanitizeUrl(url);
    return stash(
      `<a class="lmd-link is-external" href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}<span class="lmd-ext-icon" aria-hidden="true">↗</span></a>`
    );
  });
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g, (_, lead, url) => {
    const safeUrl = sanitizeUrl(url);
    return (
      lead +
      stash(
        `<a class="lmd-link is-external" href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}<span class="lmd-ext-icon" aria-hidden="true">↗</span></a>`
      )
    );
  });

  // Escape any remaining raw HTML characters safely
  s = escapeHtml(s);

  // 12. Apply CJK-Latin optical spacing to plain text before wrapping inline styles
  if (ctx.options.cjkSpacing) {
    s = applyCjkSpacing(s);
  }

  // 13. Inline formatting passes
  // Bold + Italic
  s = s.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  s = s.replace(/___(.+?)___/g, '<strong><em>$1</em></strong>');
  // Bold
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__(.+?)__/g, '<strong>$1</strong>');
  // Italic
  s = s.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^\w])_([^_\n]+?)_(?!\w)/g, '$1<em>$2</em>');
  // Strikethrough
  s = s.replace(/~~(.+?)~~/g, '<del class="lmd-del">$1</del>');
  // Highlight ==mark==
  s = s.replace(/==([^=\n]+?)==/g, '<mark class="lmd-mark">$1</mark>');
  // Underline ++ins++
  s = s.replace(/\+\+([^+\n]+?)\+\+/g, '<ins class="lmd-ins">$1</ins>');
  // Superscript ^text^ & Subscript ~text~ (single tilde, non-whitespace)
  s = s.replace(/\^([^\s^\n]+?)\^/g, '<sup class="lmd-sup">$1</sup>');
  s = s.replace(/(^|[^~])~([^\s~\n]+?)~(?!~)/g, '$1<sub class="lmd-sub">$2</sub>');

  // 14. Restore protected tokens
  let prev;
  do {
    prev = s;
    s = s.replace(/\uE000LMD(\d+)\uE001/g, (_, idx) => tokens[Number(idx)] ?? '');
  } while (s !== prev);

  return s;
}

/**
 * Render a fenced code block, Mermaid diagram block, or fenced Math block.
 */
function renderFencedBlock(info, body, ctx, isStreaming = false) {
  const meta = parseCodeMeta(info);

  // Special case 1: Mermaid diagram block
  if (meta.lang === 'mermaid') {
    const raw = body.replace(/\n$/, '');
    const lineCount = raw ? raw.split('\n').length : 0;

    if (isStreaming) {
      return `<div class="lmd-mermaid-block is-streaming" data-streaming="true" data-mermaid-raw="${escapeAttr(raw)}">
  <div class="lmd-mermaid-header">
    <div class="lmd-mermaid-title"><span class="lmd-pulse-dot"></span><span>Mermaid 图表生成中…</span></div>
    <span class="lmd-code-lines-badge">${lineCount} 行</span>
  </div>
  <div class="lmd-mermaid-streaming-skeleton">
    <div class="lmd-shimmer-bar" style="width: 58%"></div>
    <div class="lmd-shimmer-bar" style="width: 82%"></div>
    <div class="lmd-shimmer-bar" style="width: 44%"></div>
  </div>
</div>`;
    }

    const highlightedSrc = highlightCodeBlock(raw, { lang: 'text', showLineNumbers: true });
    return `<div class="lmd-mermaid-block is-loading" data-mermaid-raw="${escapeAttr(raw)}">
  <div class="lmd-mermaid-header">
    <div class="lmd-mermaid-title">
      <span class="lmd-lang-dot lmd-dot-mermaid"></span>
      <span>${escapeHtml(meta.title || 'Mermaid Diagram')}</span>
    </div>
    <div class="lmd-code-actions">
      <button type="button" class="lmd-action-btn" data-action="mermaid-toggle" title="切换源码视图">${CODE_ICON}<span>源码</span></button>
      <button type="button" class="lmd-action-btn" data-action="mermaid-zoom" title="全屏放大">${EXPAND_ICON}</button>
      <button type="button" class="lmd-action-btn" data-action="mermaid-download" title="下载 SVG">${DOWNLOAD_ICON}</button>
      <button type="button" class="lmd-action-btn" data-action="copy-raw" data-copy-text="${escapeAttr(raw)}" title="复制 Mermaid 代码">${COPY_ICON}<span class="lmd-copy-label">复制</span></button>
    </div>
  </div>
  <div class="lmd-mermaid-stage">
    <div class="lmd-mermaid-loading">正在渲染 Mermaid 图表…</div>
  </div>
  <div class="lmd-mermaid-source" hidden>
    <pre class="lmd-pre"><code>${highlightedSrc.html}</code></pre>
  </div>
</div>`;
  }

  // Special case 2: Fenced math/latex block
  if (meta.lang === 'math' || meta.lang === 'latex' || meta.lang === 'tex') {
    return renderDisplayMath(body.trim(), isStreaming);
  }

  // Standard Deluxe Code Block
  const raw = body.replace(/\n$/, '');
  const { html, lineCount, lang, label } = highlightCodeBlock(raw, meta, ctx.options.highlight);
  const autoCollapse =
    !isStreaming &&
    (meta.collapsed || (ctx.options.autoCollapseLines > 0 && lineCount > ctx.options.autoCollapseLines));

  const titleHtml = meta.title
    ? `<span class="lmd-code-filename">${escapeHtml(meta.title)}</span>`
    : '';

  const collapseBtn =
    lineCount > 8
      ? `<button type="button" class="lmd-action-btn" data-action="code-collapse" aria-expanded="${!autoCollapse}" title="折叠 / 展开代码块">${CHEVRON_ICON}</button>`
      : '';

  const streamingBadge = isStreaming
    ? '<span class="lmd-stream-pill"><span class="lmd-pulse-dot"></span>输出中</span>'
    : '';

  return `<div class="lmd-code-block${autoCollapse ? ' is-collapsed' : ''}${isStreaming ? ' is-streaming' : ''}" data-lang="${escapeAttr(lang)}">
  <div class="lmd-code-header">
    <div class="lmd-code-meta">
      <span class="lmd-lang-dot lmd-dot-${escapeAttr(lang)}"></span>
      <span class="lmd-lang-label">${escapeHtml(label)}</span>
      ${titleHtml}
      <span class="lmd-code-lines-badge">${lineCount} 行</span>
      ${streamingBadge}
    </div>
    <div class="lmd-code-actions">
      <button type="button" class="lmd-action-btn" data-action="code-wrap" aria-pressed="false" title="切换自动换行">${WRAP_ICON}</button>
      ${collapseBtn}
      <button type="button" class="lmd-action-btn lmd-copy-btn" data-action="copy-raw" data-copy-text="${escapeAttr(raw)}" title="复制代码">
        <span class="lmd-icon-copy">${COPY_ICON}</span>
        <span class="lmd-icon-check">${CHECK_ICON}</span>
        <span class="lmd-copy-label">复制</span>
      </button>
    </div>
  </div>
  <div class="lmd-code-body">
    <pre class="lmd-pre"><code class="language-${escapeAttr(lang)}">${html}</code></pre>
    ${autoCollapse ? `<button type="button" class="lmd-code-expand-overlay" data-action="code-collapse">展开全部 ${lineCount} 行代码</button>` : ''}
  </div>
</div>`;
}

/**
 * Render display math $$...$$ block with click-to-copy LaTeX source.
 */
function renderDisplayMath(expr, isStreaming = false) {
  const clean = String(expr || '').trim();
  return `<div class="lmd-math lmd-math-block${isStreaming ? ' is-math-streaming' : ''}" data-math-raw="${escapeAttr(clean)}"${
    isStreaming ? ' data-streaming="true"' : ''
  }>
  <div class="lmd-math-body"><code>${escapeHtml(clean)}</code></div>
  <button type="button" class="lmd-math-copy" data-action="copy-raw" data-copy-text="${escapeAttr(clean)}" title="复制 LaTeX 公式">${COPY_ICON}<span>LaTeX</span></button>
</div>`;
}

/**
 * Render a Callout / Admonition card.
 */
function renderCallout(type, customTitle, innerMarkdown, ctx) {
  const norm = CALLOUT_META[type] ? type : 'note';
  const meta = CALLOUT_META[norm];
  const title = customTitle ? parseInline(customTitle, ctx) : escapeHtml(meta.label);
  const bodyHtml = parseBlocks(innerMarkdown, ctx);
  return `<div class="lmd-callout lmd-callout-${norm}" role="note">
  <div class="lmd-callout-title">
    <span class="lmd-callout-icon" aria-hidden="true">${meta.icon}</span>
    <span>${title}</span>
  </div>
  <div class="lmd-callout-body">${bodyHtml}</div>
</div>`;
}

/**
 * Render an interactive Tabs block.
 */
function renderTabs(headerAttrStr, bodyMarkdown, ctx) {
  const attrs = parseAttrString(headerAttrStr);
  const groupName = attrs.group || '';
  const tabId = `lmd-tabs-${++ctx.tabGroupSeq}`;

  // Split panels on `@tab Title` or `=== Title` outside fenced code blocks
  const lines = bodyMarkdown.split('\n');
  const panels = [];
  let current = null;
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
    }

    if (!inFence) {
      const tabMatch = line.match(/^(?:@tab|===)[ \t]+(.+)$/);
      if (tabMatch) {
        if (current) panels.push(current);
        current = { title: tabMatch[1].trim(), lines: [] };
        continue;
      }
    }
    if (current) {
      current.lines.push(line);
    }
  }
  if (current) panels.push(current);

  if (!panels.length) {
    return parseBlocks(bodyMarkdown, ctx);
  }

  const buttonsHtml = panels
    .map(
      (p, idx) =>
        `<button type="button" class="lmd-tab-btn${idx === 0 ? ' is-active' : ''}" role="tab" aria-selected="${
          idx === 0
        }" data-tab-index="${idx}" data-tab-key="${escapeAttr(p.title.toLowerCase())}">${escapeHtml(p.title)}</button>`
    )
    .join('');

  const panelsHtml = panels
    .map(
      (p, idx) =>
        `<div class="lmd-tab-panel${idx === 0 ? ' is-active' : ''}" role="tabpanel" data-tab-index="${idx}"${
          idx === 0 ? '' : ' hidden'
        }>${parseBlocks(p.lines.join('\n'), ctx)}</div>`
    )
    .join('');

  return `<div class="lmd-tabs" id="${tabId}"${groupName ? ` data-tab-group="${escapeAttr(groupName)}"` : ''}>
  <div class="lmd-tabs-nav" role="tablist">
    ${buttonsHtml}
    <span class="lmd-tab-indicator" aria-hidden="true"></span>
  </div>
  <div class="lmd-tabs-panels">${panelsHtml}</div>
</div>`;
}

/**
 * Render an animated collapsible Details card.
 */
function renderDetails(title, defaultOpen, bodyMarkdown, ctx) {
  const titleHtml = parseInline(title || '查看详情', ctx);
  const bodyHtml = parseBlocks(bodyMarkdown, ctx);
  return `<div class="lmd-details${defaultOpen ? ' is-open' : ''}">
  <button type="button" class="lmd-details-summary" aria-expanded="${defaultOpen}">
    <span class="lmd-details-chevron" aria-hidden="true">${CHEVRON_ICON}</span>
    <span class="lmd-details-title">${titleHtml}</span>
  </button>
  <div class="lmd-details-content">
    <div class="lmd-details-inner">${bodyHtml}</div>
  </div>
</div>`;
}

/**
 * Render a standalone progress bar widget: `::progress[82%]{label="..." type="accent"}`.
 */
function renderProgressWidget(percentStr, attrStr = '') {
  const pct = Math.max(0, Math.min(100, parseFloat(percentStr) || 0));
  const attrs = parseAttrString(attrStr);
  const label = attrs.label || '进度';
  const type = ['accent', 'success', 'warning', 'danger'].includes(attrs.type) ? attrs.type : 'accent';
  return `<div class="lmd-progress-card lmd-progress-${type}">
  <div class="lmd-progress-meta">
    <span class="lmd-progress-label">${escapeHtml(label)}</span>
    <span class="lmd-progress-value">${pct}%</span>
  </div>
  <div class="lmd-progress-track"><div class="lmd-progress-fill" style="width:${pct}%"></div></div>
</div>`;
}

/**
 * Split a Markdown table row into cells respecting escaped pipes `\|` and inline code spans.
 */
function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells = [];
  let current = '';
  let inCode = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
      continue;
    }
    if (ch === '`') {
      inCode = !inCode;
      current += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Parse alignment row of a GFM table.
 */
function parseTableAlignments(line) {
  const cells = splitTableRow(line);
  if (!cells.length) return null;
  const aligns = [];
  for (const cell of cells) {
    if (!/^:?-{1,}:?$/.test(cell)) return null;
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) aligns.push('center');
    else if (right) aligns.push('right');
    else if (left) aligns.push('left');
    else aligns.push('');
  }
  return aligns;
}

/**
 * Check if a line starts a new block element that interrupts a paragraph.
 */
function isBlockInterrupt(line, nextLine = '') {
  if (/^\s*$/.test(line)) return true;
  if (/^[ \t]{0,3}(`{3,}|~{3,})/.test(line)) return true;
  if (/^[ \t]{0,3}\$\$/.test(line)) return true;
  if (/^[ \t]{0,3}:{3,}/.test(line)) return true;
  if (/^[ \t]{0,3}#{1,6}(?:[ \t]+|$)/.test(line)) return true;
  if (/^[ \t]{0,3}(?:(-[ \t]*){3,}|(\*[ \t]*){3,}|(_[ \t]*){3,})$/.test(line)) return true;
  if (/^[ \t]{0,3}>/.test(line)) return true;
  if (/^[ \t]{0,3}(?:[*+-]|\d+\.)[ \t]+/.test(line)) return true;
  if (/^::progress\[/.test(line.trim())) return true;
  if (line.includes('|') && nextLine && parseTableAlignments(nextLine)) return true;
  return false;
}

/**
 * Parse nested ordered/unordered lists (including GFM task checkboxes & auto progress bar).
 */
function parseListBlock(lines, startIndex, ctx) {
  const firstLine = lines[startIndex];
  const firstMatch = firstLine.match(/^([ \t]*)([*+-]|\d+\.)[ \t]+(.*)$/);
  if (!firstMatch) return { html: '', nextIndex: startIndex + 1 };

  const baseIndent = firstMatch[1].replace(/\t/g, '  ').length;
  const ordered = /\d+\./.test(firstMatch[2]);
  const startNum = ordered ? parseInt(firstMatch[2], 10) : 1;

  const items = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      // Check if list continues after blank line
      let peek = i + 1;
      while (peek < lines.length && lines[peek].trim() === '') peek += 1;
      if (peek >= lines.length) break;
      const peekMatch = lines[peek].match(/^([ \t]*)([*+-]|\d+\.)[ \t]+/);
      const peekIndent = lines[peek].match(/^([ \t]*)/)[1].replace(/\t/g, '  ').length;
      if (
        (peekMatch && peekIndent === baseIndent && (/\d+\./.test(peekMatch[2]) === ordered)) ||
        peekIndent > baseIndent
      ) {
        if (items.length) items[items.length - 1].lines.push('');
        i += 1;
        continue;
      }
      break;
    }

    const m = line.match(/^([ \t]*)([*+-]|\d+\.)[ \t]+(.*)$/);
    const indent = line.match(/^([ \t]*)/)[1].replace(/\t/g, '  ').length;

    if (m && indent === baseIndent && /\d+\./.test(m[2]) === ordered) {
      items.push({ lines: [m[3]] });
      i += 1;
    } else if (indent > baseIndent && items.length > 0) {
      // Dedent child line relative to item content
      const stripCount = Math.min(indent, baseIndent + 2);
      const dedented = line.replace(/\t/g, '  ').slice(stripCount);
      items[items.length - 1].lines.push(dedented);
      i += 1;
    } else if (!m && items.length > 0 && !isBlockInterrupt(line, lines[i + 1] || '')) {
      items[items.length - 1].lines.push(line.trim());
      i += 1;
    } else {
      break;
    }
  }

  let taskTotal = 0;
  let taskDone = 0;

  const renderedItems = items.map((item) => {
    const first = item.lines[0] || '';
    const taskMatch = first.match(/^\[([ xX])\][ \t]+(.*)$/);
    let isTask = false;
    let checked = false;
    const itemLines = [...item.lines];

    if (taskMatch) {
      isTask = true;
      checked = taskMatch[1].toLowerCase() === 'x';
      taskTotal += 1;
      if (checked) taskDone += 1;
      itemLines[0] = taskMatch[2];
    }

    // Separate top text lines vs nested sub-blocks (sublists, code blocks, etc.)
    const hasSubBlock = itemLines.slice(1).some((l) => /^([*+-]|\d+\.)[ \t]+|^```|^>/.test(l.trim()));
    let contentHtml;
    if (hasSubBlock || itemLines.includes('')) {
      contentHtml = parseBlocks(itemLines.join('\n'), ctx);
    } else {
      contentHtml = parseInline(itemLines.join('\n'), ctx);
    }

    if (isTask) {
      const box = `<span class="lmd-checkbox${checked ? ' is-checked' : ''}" role="checkbox" aria-checked="${checked}" tabindex="0">${
        checked ? CHECK_ICON : ''
      }</span>`;
      return `<li class="lmd-task-item${checked ? ' is-checked' : ''}">${box}<div class="lmd-task-body">${contentHtml}</div></li>`;
    }
    return `<li>${contentHtml}</li>`;
  });

  const tag = ordered ? 'ol' : 'ul';
  const startAttr = ordered && startNum !== 1 ? ` start="${startNum}"` : '';
  const listClass = taskTotal > 0 ? ' class="lmd-list lmd-task-list"' : ' class="lmd-list"';

  let progressHtml = '';
  if (ctx.options.taskProgress && taskTotal >= 2) {
    const pct = Math.round((taskDone / taskTotal) * 100);
    progressHtml = `<div class="lmd-task-progress">
  <div class="lmd-task-progress-head">
    <span class="lmd-task-progress-label">任务完成进度</span>
    <span class="lmd-task-progress-stat">${taskDone} / ${taskTotal} · <strong>${pct}%</strong></span>
  </div>
  <div class="lmd-progress-track"><div class="lmd-progress-fill" style="width:${pct}%"></div></div>
</div>`;
  }

  return {
    html: `${progressHtml}<${tag}${listClass}${startAttr}>${renderedItems.join('')}</${tag}>`,
    nextIndex: i,
  };
}

/**
 * Main block-level Markdown parser.
 */
export function parseBlocks(source, ctx) {
  const lines = normalizeNewlines(source).split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (/^\s*$/.test(line)) {
      i += 1;
      continue;
    }

    // 1. Fenced code block (``` or ~~~)
    const fenceOpen = line.match(/^[ \t]{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceOpen) {
      const fenceMarker = fenceOpen[1];
      const fenceChar = fenceMarker[0];
      const fenceLen = fenceMarker.length;
      const info = fenceOpen[2].trim();
      const bodyLines = [];
      let closed = false;
      let streamingMarker = false;
      i += 1;

      while (i < lines.length) {
        const cur = lines[i];
        if (cur === '<!--LMD_STREAMING_FENCE_END-->') {
          streamingMarker = true;
          closed = true;
          i += 1;
          break;
        }
        const closeRe = new RegExp(`^[ \\t]{0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
        if (closeRe.test(cur)) {
          closed = true;
          i += 1;
          break;
        }
        bodyLines.push(cur);
        i += 1;
      }

      out.push(renderFencedBlock(info, bodyLines.join('\n'), ctx, streamingMarker || !closed));
      continue;
    }

    // 2. Display Math block: $$ ... $$
    if (/^[ \t]{0,3}\$\$/.test(line)) {
      const trimmed = line.trim();
      // Single-line $$ expr $$
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const expr = trimmed.slice(2, -2).trim();
        out.push(renderDisplayMath(expr, false));
        i += 1;
        continue;
      }
      // Multi-line $$ ... $$
      const firstTail = trimmed.slice(2).trim();
      const mathLines = firstTail ? [firstTail] : [];
      let closed = false;
      let streamingMarker = false;
      i += 1;

      while (i < lines.length) {
        const cur = lines[i];
        if (cur === '<!--LMD_STREAMING_MATH_END-->') {
          streamingMarker = true;
          closed = true;
          i += 1;
          break;
        }
        if (/^[ \t]{0,3}\$\$[ \t]*$/.test(cur)) {
          closed = true;
          i += 1;
          break;
        }
        if (cur.trim().endsWith('$$')) {
          mathLines.push(cur.trim().slice(0, -2));
          closed = true;
          i += 1;
          break;
        }
        mathLines.push(cur);
        i += 1;
      }

      out.push(renderDisplayMath(mathLines.join('\n'), streamingMarker || !closed));
      continue;
    }

    // 3. Extended Containers: ::::tabs, :::details, :::info/tip/warning/danger/note/success
    const containerOpen = line.match(/^[ \t]{0,3}(:{3,})\s*([a-zA-Z]+)(?:\[(open)\])?(?:\{([^}]*)\})?(?:[ \t]+(.*))?$/);
    if (containerOpen) {
      const colonLen = containerOpen[1].length;
      const kind = containerOpen[2].toLowerCase();
      const isOpenFlag = Boolean(containerOpen[3]);
      const attrStr = containerOpen[4] || '';
      const title = (containerOpen[5] || '').trim();

      const bodyLines = [];
      let depth = 1;
      let inSubFence = false;
      let subFenceChar = '';
      let subFenceLen = 0;
      i += 1;

      while (i < lines.length) {
        const cur = lines[i];
        const fm = cur.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
        if (fm) {
          if (!inSubFence) {
            inSubFence = true;
            subFenceChar = fm[1][0];
            subFenceLen = fm[1].length;
          } else if (fm[1][0] === subFenceChar && fm[1].length >= subFenceLen) {
            inSubFence = false;
          }
        }
        if (!inSubFence) {
          if (/^[ \t]{0,3}:{3,}\s*[a-zA-Z]+/.test(cur)) {
            depth += 1;
          } else {
            const closeMatch = cur.match(/^[ \t]{0,3}(:{3,})[ \t]*$/);
            if (closeMatch && closeMatch[1].length >= colonLen) {
              depth -= 1;
              if (depth <= 0) {
                i += 1;
                break;
              }
            }
          }
        }
        bodyLines.push(cur);
        i += 1;
      }

      const body = bodyLines.join('\n');
      if (kind === 'tabs') {
        out.push(renderTabs(attrStr, body, ctx));
      } else if (kind === 'details') {
        out.push(renderDetails(title, isOpenFlag, body, ctx));
      } else {
        out.push(renderCallout(kind, title, body, ctx));
      }
      continue;
    }

    // 4. Standalone Progress Bar Widget: ::progress[78%]{label="..."}
    const progressMatch = line.trim().match(/^::progress\[([0-9.]+%?)\](?:\{([^}]*)\})?$/);
    if (progressMatch) {
      out.push(renderProgressWidget(progressMatch[1], progressMatch[2] || ''));
      i += 1;
      continue;
    }

    // 5. ATX Headings (# to ######) with optional {#custom-id}
    const headingMatch = line.match(/^[ \t]{0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#*)?[ \t]*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      let rawText = headingMatch[2].trim();
      let explicitId = '';
      const idMatch = rawText.match(/\s+\{#([a-zA-Z0-9_-]+)\}\s*$/);
      if (idMatch) {
        explicitId = idMatch[1];
        rawText = rawText.slice(0, idMatch.index).trim();
      }
      const inlineHtml = parseInline(rawText, ctx);
      const plainText = stripHtml(inlineHtml);
      const id = explicitId || ctx.slugify(plainText);
      ctx.headings.push({ id, text: plainText, level });

      const anchor = ctx.options.headingAnchors
        ? `<a class="lmd-heading-anchor" href="#${escapeAttr(id)}" aria-label="复制标题链接">${ANCHOR_ICON}</a>`
        : '';

      out.push(`<h${level} class="lmd-h lmd-h${level}" id="${escapeAttr(id)}">${anchor}<span class="lmd-h-text">${inlineHtml}</span></h${level}>`);
      i += 1;
      continue;
    }

    // 6. Horizontal Rule (CommonMark: 3+ matching -, *, or _)
    if (/^[ \t]{0,3}(?:(-[ \t]*){3,}|(\*[ \t]*){3,}|(_[ \t]*){3,})$/.test(line)) {
      out.push('<hr class="lmd-hr" />');
      i += 1;
      continue;
    }

    // 7. Blockquotes & GitHub Alerts (> [!NOTE], > [!TIP], > [!IMPORTANT], > [!WARNING], > [!CAUTION])
    if (/^[ \t]{0,3}>/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && (/^[ \t]{0,3}>/.test(lines[i]) || (lines[i].trim() !== '' && !isBlockInterrupt(lines[i], lines[i + 1] || '')))) {
        quoteLines.push(lines[i].replace(/^[ \t]{0,3}> ?/, ''));
        i += 1;
      }
      const alertMatch = quoteLines[0]?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|INFO|SUCCESS|DANGER)\](?:[ \t]+(.*))?$/i);
      if (alertMatch) {
        const alertType = alertMatch[1].toLowerCase();
        const customTitle = (alertMatch[2] || '').trim();
        out.push(renderCallout(alertType, customTitle, quoteLines.slice(1).join('\n'), ctx));
      } else {
        out.push(`<blockquote class="lmd-blockquote">${parseBlocks(quoteLines.join('\n'), ctx)}</blockquote>`);
      }
      continue;
    }

    // 8. GFM Tables
    if (line.includes('|') && i + 1 < lines.length) {
      const aligns = parseTableAlignments(lines[i + 1]);
      if (aligns) {
        const headers = splitTableRow(line);
        const rows = [];
        i += 2;
        while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
          rows.push(splitTableRow(lines[i]));
          i += 1;
        }
        const ths = headers
          .map((cell, idx) => {
            const align = aligns[idx] ? ` style="text-align:${aligns[idx]}"` : '';
            return `<th${align}>${parseInline(cell, ctx)}</th>`;
          })
          .join('');
        const trs = rows
          .map((row) => {
            const tds = headers
              .map((_, idx) => {
                const align = aligns[idx] ? ` style="text-align:${aligns[idx]}"` : '';
                return `<td${align}>${parseInline(row[idx] ?? '', ctx)}</td>`;
              })
              .join('');
            return `<tr>${tds}</tr>`;
          })
          .join('');
        out.push(
          `<div class="lmd-table-wrap"><table class="lmd-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`
        );
        continue;
      }
    }

    // 9. Lists (Unordered, Ordered, Task Lists)
    if (/^[ \t]{0,3}(?:[*+-]|\d+\.)[ \t]+/.test(line)) {
      const { html, nextIndex } = parseListBlock(lines, i, ctx);
      out.push(html);
      i = nextIndex;
      continue;
    }

    // 10. Paragraph (collecting contiguous text lines until blank line or block interrupt)
    const paraLines = [line];
    i += 1;
    while (i < lines.length && !isBlockInterrupt(lines[i], lines[i + 1] || '')) {
      paraLines.push(lines[i]);
      i += 1;
    }

    const rawPara = paraLines.join('\n').trim();
    // Auto-upgrade standalone image paragraph into a crisp <figure> with caption & lightbox
    const soloImage = parseStandaloneImage(rawPara);
    if (soloImage) {
      out.push(renderImageTag(soloImage.label, soloImage.url, soloImage.title, true));
    } else {
      // Preserve explicit hard line breaks (trailing two spaces or backslash)
      const htmlPara = rawPara
        .split(/(?: {2,}|\\)\n/)
        .map((seg) => parseInline(seg.replace(/\n/g, ' '), ctx))
        .join('<br />');
      out.push(`<p class="lmd-p">${htmlPara}</p>`);
    }
  }

  return out.join('\n');
}

/**
 * Render collected footnotes footer section.
 */
export function renderFootnotesSection(ctx) {
  if (!ctx.footnoteOrder.length) return '';
  const items = ctx.footnoteOrder
    .map((id, idx) => {
      const num = idx + 1;
      const body = parseInline(ctx.footnotes.get(id) || '', ctx);
      return `<li class="lmd-fn-item" id="lmd-fn-${escapeAttr(id)}">
        <span class="lmd-fn-num">${num}</span>
        <div class="lmd-fn-text">${body} <a class="lmd-fn-back" href="#lmd-fnref-${escapeAttr(id)}" title="返回正文">↩</a></div>
      </li>`;
    })
    .join('');

  return `<section class="lmd-footnotes" aria-label="脚注">
  <div class="lmd-footnotes-title">注释与参考</div>
  <ol class="lmd-footnotes-list">${items}</ol>
</section>`;
}

/**
 * Full synchronous parse entry: returns `{ html, headings, footnotes }`.
 */
export function parseMarkdown(markdown = '', options = {}) {
  const ctx = createParseContext(options);
  const cleaned = extractDefinitions(markdown, ctx);
  let html = parseBlocks(cleaned, ctx);
  if (ctx.options.appendFootnotes && ctx.footnoteOrder.length > 0) {
    html += '\n' + renderFootnotesSection(ctx);
  }
  return {
    html,
    headings: ctx.headings,
    footnotes: ctx.footnoteOrder.map((id, i) => ({
      id,
      index: i + 1,
      raw: ctx.footnotes.get(id) || '',
    })),
  };
}
