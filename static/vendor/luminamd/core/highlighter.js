/**
 * LuminaMD Built-in Lightweight Syntax Highlighter
 * Zero-dependency, synchronous tokenizer for 60fps AI streaming and crisp Linear/Stripe code themes.
 * Supports custom external highlighters (e.g. Shiki / highlight.js) via engine options.
 */

import { escapeHtml } from './utils.js';

const LANG_ALIASES = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  rs: 'rust',
  golang: 'go',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  ps1: 'bash',
  powershell: 'bash',
  yml: 'yaml',
  xml: 'html',
  svg: 'html',
  vue: 'html',
  scss: 'css',
  less: 'css',
  jsonc: 'json',
  md: 'markdown',
  'c++': 'cpp',
  cc: 'cpp',
  h: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  plaintext: 'text',
  txt: 'text',
};

const DISPLAY_NAMES = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  rust: 'Rust',
  go: 'Go',
  html: 'HTML',
  css: 'CSS',
  json: 'JSON',
  bash: 'Shell',
  sql: 'SQL',
  yaml: 'YAML',
  diff: 'Diff',
  markdown: 'Markdown',
  cpp: 'C++',
  c: 'C',
  java: 'Java',
  csharp: 'C#',
  swift: 'Swift',
  kotlin: 'Kotlin',
  text: 'Plain Text',
};

export function normalizeLanguage(lang = 'text') {
  const clean = String(lang || 'text').toLowerCase().trim();
  return LANG_ALIASES[clean] || clean || 'text';
}

export function getLanguageLabel(lang = 'text') {
  const norm = normalizeLanguage(lang);
  return DISPLAY_NAMES[norm] || norm.toUpperCase();
}

const KEYWORDS = {
  javascript: /\b(?:async|await|break|case|catch|class|const|continue|debugger|default|delete|do|else|export|extends|finally|for|from|function|get|if|import|in|instanceof|let|new|of|return|set|static|super|switch|this|throw|try|typeof|var|void|while|with|yield)\b/,
  typescript: /\b(?:abstract|as|asserts|async|await|break|case|catch|class|const|continue|debugger|declare|default|delete|do|else|enum|export|extends|finally|for|from|function|get|if|implements|import|in|infer|instanceof|interface|is|keyof|let|module|namespace|new|of|override|private|protected|public|readonly|return|satisfies|set|static|super|switch|this|throw|try|type|typeof|var|void|while|with|yield)\b/,
  python: /\b(?:and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|match|nonlocal|not|or|pass|raise|return|try|while|with|yield)\b/,
  rust: /\b(?:as|async|await|break|const|continue|crate|dyn|else|enum|extern|fn|for|if|impl|in|let|loop|match|mod|move|mut|pub|ref|return|self|Self|static|struct|super|trait|type|unsafe|use|where|while)\b/,
  go: /\b(?:break|case|chan|const|continue|default|defer|else|fallthrough|for|func|go|goto|if|import|interface|map|package|range|return|select|struct|switch|type|var)\b/,
  cpp: /\b(?:alignas|alignof|auto|bool|break|case|catch|char|class|const|constexpr|continue|default|delete|do|double|else|enum|explicit|export|extern|float|for|friend|goto|if|inline|int|long|mutable|namespace|new|noexcept|nullptr|operator|private|protected|public|return|short|signed|sizeof|static|struct|switch|template|this|throw|try|typedef|typename|union|unsigned|using|virtual|void|volatile|while)\b/,
  java: /\b(?:abstract|assert|boolean|break|byte|case|catch|char|class|const|continue|default|do|double|else|enum|extends|final|finally|float|for|if|implements|import|instanceof|int|interface|long|native|new|package|private|protected|public|record|return|sealed|short|static|strictfp|super|switch|synchronized|this|throw|throws|transient|try|var|void|volatile|while)\b/,
  sql: /\b(?:ADD|ALL|ALTER|AND|AS|ASC|BETWEEN|BY|CASE|CHECK|COLUMN|CREATE|DATABASE|DEFAULT|DELETE|DESC|DISTINCT|DROP|ELSE|END|EXISTS|FOREIGN|FROM|FULL|GROUP|HAVING|IN|INDEX|INNER|INSERT|INTO|IS|JOIN|KEY|LEFT|LIKE|LIMIT|NOT|NULL|OFFSET|ON|OR|ORDER|OUTER|PRIMARY|REFERENCES|RIGHT|SELECT|SET|TABLE|THEN|TOP|UNION|UNIQUE|UPDATE|VALUES|VIEW|WHEN|WHERE|WITH)\b/i,
  bash: /\b(?:if|then|else|elif|fi|for|while|do|done|case|esac|in|function|return|exit|export|local|readonly|unset|echo|printf|cd|ls|cat|grep|sed|awk|curl|npm|pnpm|yarn|npx|git|python|node|docker|sudo|chmod|mkdir|rm|cp|mv)\b/,
};

const BUILTINS = {
  javascript: /\b(?:true|false|null|undefined|NaN|Infinity|console|window|document|Promise|Array|Object|Map|Set|WeakMap|Date|Math|JSON|RegExp|Error|Symbol|BigInt|Number|String|Boolean|URL|fetch)\b/,
  typescript: /\b(?:true|false|null|undefined|NaN|Infinity|any|unknown|never|string|number|boolean|symbol|bigint|object|Promise|Record|Partial|Required|Pick|Omit|Readonly|Array|Map|Set|HTMLElement|Element|console|window|document|JSON|Math|Date|Error|URL)\b/,
  python: /\b(?:True|False|None|self|cls|print|len|range|dict|list|set|tuple|str|int|float|bool|enumerate|zip|map|filter|sum|min|max|sorted|isinstance|type|open|super|Exception)\b/,
  rust: /\b(?:true|false|Some|None|Ok|Err|Option|Result|Vec|String|Box|Rc|Arc|HashMap|HashSet|usize|isize|u8|u16|u32|u64|i8|i16|i32|i64|f32|f64|bool|char|str|println!|format!|vec!)\b/,
  go: /\b(?:true|false|nil|iota|string|int|int8|int16|int32|int64|uint|float32|float64|bool|byte|rune|error|any|make|new|len|cap|append|copy|close|delete|panic|recover|fmt)\b/,
};

function buildRules(lang) {
  if (lang === 'json') {
    return [
      { type: 'comment', re: /\/\/[^\n]*|\/\*[\s\S]*?\*\//y },
      { type: 'property', re: /"(?:\\.|[^"\\])*"(?=\s*:)/y },
      { type: 'string', re: /"(?:\\.|[^"\\])*"/y },
      { type: 'number', re: /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/y },
      { type: 'boolean', re: /\b(?:true|false|null)\b/y },
      { type: 'punctuation', re: /[{}[\]:,]/y },
    ];
  }

  if (lang === 'html') {
    return [
      { type: 'comment', re: /<!--[\s\S]*?-->/y },
      { type: 'doctype', re: /<!DOCTYPE[^>]*>/iy },
      { type: 'tag', re: /<\/?[A-Za-z][A-Za-z0-9:-]*/y },
      { type: 'punctuation', re: /\/?>/y },
      { type: 'attr-name', re: /\b[A-Za-z_:][A-Za-z0-9_.:-]*(?=\s*=)/y },
      { type: 'string', re: /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/y },
      { type: 'operator', re: /=/y },
    ];
  }

  if (lang === 'css') {
    return [
      { type: 'comment', re: /\/\*[\s\S]*?\*\//y },
      { type: 'keyword', re: /@[A-Za-z-]+/y },
      { type: 'string', re: /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/y },
      { type: 'variable', re: /--[A-Za-z0-9-_]+/y },
      { type: 'property', re: /[A-Za-z-]+(?=\s*:)/y },
      { type: 'function', re: /[A-Za-z-]+(?=\()/y },
      { type: 'number', re: /#[0-9a-fA-F]{3,8}\b|-?\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|s|ms|deg|fr)?\b/y },
      { type: 'selector', re: /[.#][A-Za-z_-][A-Za-z0-9_-]*/y },
      { type: 'punctuation', re: /[{}();:,]/y },
    ];
  }

  if (lang === 'yaml') {
    return [
      { type: 'comment', re: /#[^\n]*/y },
      { type: 'property', re: /^[ \t-]*[A-Za-z0-9_.-]+(?=\s*:)/my },
      { type: 'string', re: /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/y },
      { type: 'boolean', re: /\b(?:true|false|null|yes|no)\b/iy },
      { type: 'number', re: /-?\b\d+(?:\.\d+)?\b/y },
      { type: 'punctuation', re: /[:[\]{},-]/y },
    ];
  }

  if (lang === 'bash') {
    return [
      { type: 'comment', re: /#[^\n]*/y },
      { type: 'string', re: /"(?:\\.|[^"\\])*"|'[^']*'/y },
      { type: 'variable', re: /\$\{[^}]+\}|\$[A-Za-z_][A-Za-z0-9_]*|\$[0-9@*?#]/y },
      { type: 'attr-name', re: /(?:^|\s)--?[A-Za-z0-9-]+/y },
      { type: 'keyword', re: new RegExp(KEYWORDS.bash.source, 'y') },
      { type: 'number', re: /\b\d+(?:\.\d+)?\b/y },
      { type: 'operator', re: /[|&;><=]+/y },
    ];
  }

  if (lang === 'sql') {
    return [
      { type: 'comment', re: /--[^\n]*|\/\*[\s\S]*?\*\//y },
      { type: 'string', re: /'(?:''|[^'])*'|"(?:\\.|[^"\\])*"/y },
      { type: 'keyword', re: new RegExp(KEYWORDS.sql.source, 'iy') },
      { type: 'function', re: /\b[A-Za-z_][A-Za-z0-9_]*(?=\s*\()/y },
      { type: 'number', re: /\b\d+(?:\.\d+)?\b/y },
      { type: 'operator', re: /[=<>!+\-*/]+/y },
      { type: 'punctuation', re: /[(),.;]/y },
    ];
  }

  if (lang === 'markdown') {
    return [
      { type: 'keyword', re: /^#{1,6}\s[^\n]*/my },
      { type: 'string', re: /`[^`\n]+`/y },
      { type: 'function', re: /\[[^\]]+\]\([^)]+\)/y },
      { type: 'boolean', re: /\*\*[^*]+\*\*|==[^=]+==/y },
      { type: 'comment', re: /^>[^\n]*/my },
    ];
  }

  // General C-family / JS / TS / Python / Rust / Go
  const rules = [];
  if (lang === 'python') {
    rules.push({ type: 'comment', re: /#[^\n]*/y });
    rules.push({ type: 'string', re: /"""[\s\S]*?"""|'''[\s\S]*?'''|f?"(?:\\.|[^"\\])*"|f?'(?:\\.|[^'\\])*'/y });
    rules.push({ type: 'decorator', re: /@[A-Za-z_][A-Za-z0-9_.]*/y });
  } else {
    rules.push({ type: 'comment', re: /\/\/[^\n]*|\/\*[\s\S]*?\*\//y });
    rules.push({ type: 'string', re: /`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/y });
    rules.push({ type: 'decorator', re: /@[A-Za-z_][A-Za-z0-9_]*/y });
  }

  const kw = KEYWORDS[lang] || KEYWORDS.typescript;
  rules.push({ type: 'keyword', re: new RegExp(kw.source, 'y') });

  const bi = BUILTINS[lang] || BUILTINS.typescript;
  if (bi) {
    rules.push({ type: 'builtin', re: new RegExp(bi.source, 'y') });
  }

  rules.push({ type: 'class-name', re: /\b[A-Z][A-Za-z0-9_]*\b/y });
  rules.push({ type: 'function', re: /\b[a-zA-Z_][A-Za-z0-9_]*(?=\s*\()/y });
  rules.push({ type: 'number', re: /\b0[xX][0-9a-fA-F_]+\b|\b0[bB][01_]+\b|\b\d+(?:_\d+)*(?:\.\d+(?:_\d+)*)?(?:[eE][+-]?\d+)?n?\b/y });
  rules.push({ type: 'operator', re: /===|!==|=>|<=|>=|&&|\|\||\?\?|\.\.\.|[+\-*/%=<>!&|^~?:]/y });
  rules.push({ type: 'punctuation', re: /[{}[\]();,.]/y });

  return rules;
}

const RULES_CACHE = new Map();

function getRules(lang) {
  let cached = RULES_CACHE.get(lang);
  if (!cached) {
    cached = buildRules(lang);
    RULES_CACHE.set(lang, cached);
  }
  return cached;
}

/**
 * Tokenize a code string into an array of `{ type, value }` tokens (supports multi-line spans).
 */
function tokenizeCode(code, lang = 'text') {
  const norm = normalizeLanguage(lang);
  if (!code || norm === 'text') {
    return [{ type: null, value: code }];
  }

  const rules = getRules(norm);
  const tokens = [];
  let pos = 0;
  let plainBuf = '';
  const len = code.length;

  const flushPlain = () => {
    if (plainBuf) {
      tokens.push({ type: null, value: plainBuf });
      plainBuf = '';
    }
  };

  while (pos < len) {
    let matched = false;
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      rule.re.lastIndex = pos;
      const m = rule.re.exec(code);
      if (m && m[0].length > 0) {
        flushPlain();
        tokens.push({ type: rule.type, value: m[0] });
        pos += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      plainBuf += code[pos];
      pos += 1;
    }
  }
  flushPlain();
  return tokens;
}

/**
 * Split multi-line token stream into per-line HTML strings, properly closing/reopening spans across `\n`.
 */
function tokensToHtmlLines(tokens, expectedLineCount) {
  const htmlLines = [''];
  for (const tok of tokens) {
    const parts = tok.value.split('\n');
    for (let p = 0; p < parts.length; p++) {
      if (p > 0) htmlLines.push('');
      const segment = parts[p];
      if (!segment) continue;
      const escaped = escapeHtml(segment);
      htmlLines[htmlLines.length - 1] += tok.type
        ? `<span class="lmd-tok-${tok.type}">${escaped}</span>`
        : escaped;
    }
  }
  while (htmlLines.length < expectedLineCount) {
    htmlLines.push('');
  }
  return htmlLines;
}

/**
 * Tokenize a single line or block of code into safe HTML with `.lmd-tok-*` classes.
 */
export function highlightInlineCode(code, lang = 'text') {
  const norm = normalizeLanguage(lang);
  if (!code || norm === 'text') {
    return escapeHtml(code);
  }
  return tokenizeCode(code, norm)
    .map((tok) => (tok.type ? `<span class="lmd-tok-${tok.type}">${escapeHtml(tok.value)}</span>` : escapeHtml(tok.value)))
    .join('');
}

/**
 * Detect magic diff/highlight markers inside code lines:
 *   // [!code ++]  |  # [!code ++]
 *   // [!code --]  |  # [!code --]
 *   // [!code highlight]
 */
const MAGIC_MARKER_RE = /\s*(?:\/\/|#|--|\/\*)\s*\[!code\s+(\+\+|--|highlight)\]\s*(?:\*\/)?\s*$/;

/**
 * Render highlighted code lines with line numbers, line highlights, diff markers,
 * and full multi-line comment / template-string / docstring highlighting.
 */
export function highlightCodeBlock(rawCode, meta = {}, customHighlighter = null) {
  const lang = normalizeLanguage(meta.lang || 'text');
  // Strip single trailing newline from fenced block body
  const code = String(rawCode).replace(/\n$/, '');
  const rawLines = code.split('\n');
  const highlightLines = meta.highlightLines || new Set();
  const isDiffLang = lang === 'diff';

  // Pass 1: Extract line-level diff / highlight metadata and strip magic markers
  const cleanedLines = [];
  const lineTypes = [];

  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineNum = idx + 1;
    let lineText = rawLines[idx];
    let lineType = '';

    if (isDiffLang) {
      if (lineText.startsWith('+') && !lineText.startsWith('+++')) {
        lineType = 'diff-add';
      } else if (lineText.startsWith('-') && !lineText.startsWith('---')) {
        lineType = 'diff-remove';
      } else if (lineText.startsWith('@@')) {
        lineType = 'diff-meta';
      }
    } else {
      const magic = lineText.match(MAGIC_MARKER_RE);
      if (magic) {
        lineText = lineText.replace(MAGIC_MARKER_RE, '');
        if (magic[1] === '++') lineType = 'diff-add';
        else if (magic[1] === '--') lineType = 'diff-remove';
        else if (magic[1] === 'highlight') lineType = 'highlight';
      }
    }

    if (!lineType && highlightLines.has(lineNum)) {
      lineType = 'highlight';
    }

    cleanedLines.push(lineText);
    lineTypes.push(lineType);
  }

  // Pass 2: Highlight entire block at once (preserving multi-line comments & strings)
  let highlightedLines;
  if (typeof customHighlighter === 'function') {
    highlightedLines = cleanedLines.map((lineText) => {
      try {
        return customHighlighter(lineText, lang);
      } catch {
        return highlightInlineCode(lineText, lang);
      }
    });
  } else if (isDiffLang) {
    highlightedLines = cleanedLines.map((lineText, idx) =>
      lineTypes[idx] === 'diff-meta'
        ? `<span class="lmd-tok-keyword">${escapeHtml(lineText)}</span>`
        : escapeHtml(lineText)
    );
  } else {
    const tokens = tokenizeCode(cleanedLines.join('\n'), lang);
    highlightedLines = tokensToHtmlLines(tokens, cleanedLines.length);
  }

  const renderedLines = cleanedLines.map((_, idx) => {
    const lineNum = idx + 1;
    const lineType = lineTypes[idx];
    const htmlLine = highlightedLines[idx] || '';

    const classes = ['lmd-code-line'];
    if (lineType === 'highlight') classes.push('is-highlighted');
    if (lineType === 'diff-add') classes.push('is-diff-add');
    if (lineType === 'diff-remove') classes.push('is-diff-remove');
    if (lineType === 'diff-meta') classes.push('is-diff-meta');

    const gutterSign =
      lineType === 'diff-add'
        ? '<span class="lmd-diff-sign" aria-hidden="true">+</span>'
        : lineType === 'diff-remove'
          ? '<span class="lmd-diff-sign" aria-hidden="true">-</span>'
          : '';

    const lineNumberHtml = meta.showLineNumbers !== false
      ? `<span class="lmd-line-num" aria-hidden="true">${lineNum}</span>`
      : '';

    return `<span class="${classes.join(' ')}" data-line="${lineNum}">${lineNumberHtml}${gutterSign}<span class="lmd-line-content">${htmlLine || '&#8203;'}</span></span>`;
  });

  return {
    html: renderedLines.join('\n'),
    lineCount: rawLines.length,
    lang,
    label: getLanguageLabel(lang),
  };
}
