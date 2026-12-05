/**
 * LuminaMD Zero-Flicker AI Streaming Renderer
 *
 * Designed specifically for LLM / AI chat streaming output:
 * 1. Fault-tolerant preprocessor (`healIncompleteMarkdown`) auto-closes unfinished code fences,
 *    math blocks, containers, bold/italic/highlight/inline-code, and partial links so raw syntax
 *    never flickers or breaks layout mid-token.
 * 2. Block-level incremental DOM reconciler (`StreamRenderer`) hashes each completed top-level
 *    block and leaves already-rendered DOM subtrees (Mermaid SVGs, KaTeX, code scroll positions,
 *    tabs, details) 100% untouched while only patching the active tail block at 60fps via rAF.
 */

import { createParseContext, extractDefinitions, parseBlocks, renderFootnotesSection } from './parser.js';
import { hydrateMath, hydrateMermaid } from './plugins.js';
import { hashString, normalizeNewlines } from './utils.js';

/**
 * Auto-heal incomplete Markdown syntax at the trailing edge of an AI token stream.
 */
export function healIncompleteMarkdown(raw = '') {
  if (!raw) return '';
  const text = normalizeNewlines(raw);
  const lines = text.split('\n');

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let inMathBlock = false;
  const containerStack = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Track fenced code blocks
    const fm = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
    if (fm && !inMathBlock) {
      const marker = fm[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen && /^\s*$/.test(line.slice(fm[0].length))) {
        inFence = false;
      }
      continue;
    }

    if (inFence) continue;

    // Track $$ display math blocks
    if (/^[ \t]{0,3}\$\$/.test(line)) {
      const trimmed = line.trim();
      if (!(trimmed.length > 4 && trimmed.endsWith('$$'))) {
        inMathBlock = !inMathBlock;
      }
      continue;
    }

    if (inMathBlock) continue;

    // Track ::: / :::: custom containers
    const openCont = line.match(/^[ \t]{0,3}(:{3,})\s*[a-zA-Z]+/);
    if (openCont) {
      containerStack.push(openCont[1].length);
      continue;
    }
    const closeCont = line.match(/^[ \t]{0,3}(:{3,})[ \t]*$/);
    if (closeCont && containerStack.length > 0) {
      const top = containerStack[containerStack.length - 1];
      if (closeCont[1].length >= top) {
        containerStack.pop();
      }
    }
  }

  let healed = text;

  // 1. If inside an unclosed code fence, append streaming sentinel so parser renders live highlight
  //    (and Mermaid renders a shimmer card instead of syntax error)
  if (inFence) {
    healed += '\n<!--LMD_STREAMING_FENCE_END-->';
    for (let c = containerStack.length - 1; c >= 0; c--) {
      healed += '\n' + ':'.repeat(containerStack[c]);
    }
    return healed;
  }

  // 2. If inside an unclosed $$ display math block
  if (inMathBlock) {
    healed += '\n<!--LMD_STREAMING_MATH_END-->';
    for (let c = containerStack.length - 1; c >= 0; c--) {
      healed += '\n' + ':'.repeat(containerStack[c]);
    }
    return healed;
  }

  // 3. Heal trailing inline tokens on the very last line
  const lastIdx = lines.length - 1;
  let lastLine = lines[lastIdx];

  // Heal incomplete inline link `[text](https://partial...` -> show clean text until `)` arrives
  lastLine = lastLine.replace(/(!?)\[([^\]\n]+)\]\([^)\n]*$/, (_, bang, label) => {
    if (bang) return `🖼️ ${label}…`;
    return `${label}`;
  });

  // Count unescaped backticks on last line
  const backticks = (lastLine.match(/(?<!\\)`/g) || []).length;
  if (backticks % 2 === 1) {
    lastLine += '`';
  } else {
    // Only heal emphasis/highlight/strike when not inside an inline code span
    const cleanForCount = lastLine.replace(/`[^`]*`/g, '');

    // Bold **
    const boldMatches = cleanForCount.match(/(?<!\\)\*\*/g) || [];
    if (boldMatches.length % 2 === 1) {
      lastLine += '**';
    }

    // Highlight ==
    const markMatches = cleanForCount.match(/(?<!\\)==/g) || [];
    if (markMatches.length % 2 === 1) {
      lastLine += '==';
    }

    // Strikethrough ~~
    const strikeMatches = cleanForCount.match(/(?<!\\)~~/g) || [];
    if (strikeMatches.length % 2 === 1) {
      lastLine += '~~';
    }

    // Underline ++
    const insMatches = cleanForCount.match(/(?<!\\)\+\+/g) || [];
    if (insMatches.length % 2 === 1) {
      lastLine += '++';
    }
  }

  lines[lastIdx] = lastLine;
  healed = lines.join('\n');

  // 4. Auto-close any open containers so callouts/tabs/details appear progressively
  for (let c = containerStack.length - 1; c >= 0; c--) {
    healed += '\n' + ':'.repeat(containerStack[c]);
  }

  return healed;
}

/**
 * Split Markdown text into top-level logical blocks without splitting inside fences, math, or containers.
 */
export function splitTopLevelBlocks(source = '') {
  const lines = normalizeNewlines(source).split('\n');
  const blocks = [];
  let buf = [];

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let inMath = false;
  let containerDepth = 0;

  const flush = () => {
    const joined = buf.join('\n').trim();
    if (joined) blocks.push(joined);
    buf = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Inside or toggling fenced code block
    const fm = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
    if (fm && !inMath) {
      const marker = fm[1];
      if (!inFence) {
        if (containerDepth === 0 && buf.length > 0 && !/^[ \t]{0,3}(?:[*+-]|\d+\.|>)/.test(buf[0])) {
          flush();
        }
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
        buf.push(line);
      } else if (marker[0] === fenceChar && marker.length >= fenceLen && /^\s*$/.test(line.slice(fm[0].length))) {
        buf.push(line);
        inFence = false;
        if (containerDepth === 0) flush();
      } else {
        buf.push(line);
      }
      continue;
    }

    if (inFence) {
      buf.push(line);
      continue;
    }

    // Display math $$
    if (/^[ \t]{0,3}\$\$/.test(line)) {
      const trimmed = line.trim();
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        if (containerDepth === 0) flush();
        buf.push(line);
        if (containerDepth === 0) flush();
      } else if (!inMath) {
        if (containerDepth === 0) flush();
        inMath = true;
        buf.push(line);
      } else {
        buf.push(line);
        inMath = false;
        if (containerDepth === 0) flush();
      }
      continue;
    }

    if (inMath) {
      buf.push(line);
      continue;
    }

    // Containers ::: / ::::
    if (/^[ \t]{0,3}:{3,}\s*[a-zA-Z]+/.test(line)) {
      if (containerDepth === 0) flush();
      containerDepth += 1;
      buf.push(line);
      continue;
    }
    if (containerDepth > 0 && /^[ \t]{0,3}:{3,}[ \t]*$/.test(line)) {
      buf.push(line);
      containerDepth -= 1;
      if (containerDepth === 0) flush();
      continue;
    }
    if (containerDepth > 0) {
      buf.push(line);
      continue;
    }

    // Blank line ends top-level block (unless next line is a continued indented list item)
    if (line.trim() === '') {
      const next = lines[i + 1] || '';
      const isListContinuation =
        buf.length > 0 &&
        /^[ \t]{0,3}(?:[*+-]|\d+\.)[ \t]+/.test(buf[0]) &&
        (/^[ \t]{2,}/.test(next) || /^[ \t]{0,3}(?:[*+-]|\d+\.)[ \t]+/.test(next));
      if (isListContinuation) {
        buf.push(line);
      } else {
        flush();
      }
      continue;
    }

    // ATX Heading or HR always starts its own top-level block
    if (
      /^[ \t]{0,3}#{1,6}[ \t]+/.test(line) ||
      /^[ \t]{0,3}(?:(-[ \t]*){3,}|(\*[ \t]*){3,}|(_[ \t]*){3,})$/.test(line)
    ) {
      flush();
      buf.push(line);
      flush();
      continue;
    }

    buf.push(line);
  }

  flush();
  return blocks;
}

/**
 * Incremental, zero-flicker DOM streaming renderer for AI responses & live feeds.
 */
export class StreamRenderer {
  constructor(engine, container, options = {}) {
    this.engine = engine;
    this.container = container;
    this.options = {
      showCaret: true,
      autoScroll: false,
      scrollContainer: null,
      onUpdate: null,
      onFinish: null,
      ...options,
    };

    this.buffer = '';
    this.isStreaming = false;
    this.rafId = 0;
    this.dirty = false;
    this.blockNodes = [];
    this.blockMeta = []; // Per-block cached { key, headings, footnoteIds } for true O(1) reuse
    this.footnoteNode = null;
  }

  /**
   * Reset stream state and clear the container.
   */
  reset() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.buffer = '';
    this.isStreaming = false;
    this.dirty = false;
    this.blockNodes = [];
    this.blockMeta = [];
    this.footnoteNode = null;
    this.container.innerHTML = '';
    this.container.classList.remove('is-lmd-streaming');
  }

  /**
   * Append a new streamed chunk (e.g. token from SSE / Fetch ReadableStream).
   */
  append(chunk = '') {
    if (!chunk) return;
    this.buffer += chunk;
    this.isStreaming = true;
    this.container.classList.add('is-lmd-streaming');
    this.scheduleFlush();
  }

  /**
   * Replace the accumulated markdown text during streaming (for snapshot-based streams).
   */
  setText(fullText = '', streaming = true) {
    this.buffer = String(fullText || '');
    this.isStreaming = streaming;
    this.container.classList.toggle('is-lmd-streaming', streaming);
    this.scheduleFlush();
  }

  /**
   * Mark stream as finished, remove streaming cursor, and perform final pass.
   */
  async finish() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.isStreaming = false;
    this.container.classList.remove('is-lmd-streaming');
    await this.flush(true);
    if (typeof this.options.onFinish === 'function') {
      this.options.onFinish(this.buffer);
    }
  }

  scheduleFlush() {
    this.dirty = true;
    if (this.rafId) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0;
      if (this.dirty) {
        this.dirty = false;
        this.flush(false);
      }
    });
  }

  async flush(isFinal = false) {
    const source = this.isStreaming && !isFinal ? healIncompleteMarkdown(this.buffer) : this.buffer;
    const ctx = createParseContext({
      ...this.engine.options,
      appendFootnotes: false,
    });

    const cleaned = extractDefinitions(source, ctx);
    const blocks = splitTopLevelBlocks(cleaned);
    const theme = this.engine.getTheme();

    // Compute lightweight definition signatures so blocks referencing footnotes/link-refs
    // refresh automatically once definitions stream in at the end, without touching other blocks.
    let fnDefsSig = '';
    if (ctx.footnotes.size > 0) {
      const parts = [];
      for (const [k, v] of ctx.footnotes) parts.push(`${k}=${v}`);
      fnDefsSig = hashString(parts.join('\u0000'));
    }
    let refDefsSig = '';
    if (ctx.refs.size > 0) {
      const parts = [];
      for (const [k, v] of ctx.refs) parts.push(`${k}=${v.url}|${v.title}`);
      refDefsSig = hashString(parts.join('\u0000'));
    }

    // Remove surplus block nodes if text shrank
    while (this.blockNodes.length > blocks.length) {
      const removed = this.blockNodes.pop();
      this.blockMeta.pop();
      removed?.remove();
    }

    const updatedNodes = [];

    for (let i = 0; i < blocks.length; i++) {
      const blockText = blocks[i];
      const isTail = i === blocks.length - 1;
      const streamingFlag = this.isStreaming && !isFinal && isTail;

      const usesFn = blockText.includes('[^');
      const usesRef = blockText.includes('][');
      const depSig = `${usesFn ? fnDefsSig : ''}|${usesRef ? refDefsSig : ''}`;
      const key = hashString(`${i}:${streamingFlag ? 'S' : 'F'}:${depSig}:${blockText}`);

      let node = this.blockNodes[i];
      const prevMeta = this.blockMeta[i];

      // True O(1) cache hit: skip parseBlocks completely and replay cached heading/footnote metadata!
      if (node && prevMeta && prevMeta.key === key) {
        for (const h of prevMeta.headings) {
          ctx.headings.push(h);
        }
        for (const fnId of prevMeta.footnoteIds) {
          if (!ctx.footnoteIndexMap.has(fnId)) {
            ctx.footnoteOrder.push(fnId);
            ctx.footnoteIndexMap.set(fnId, ctx.footnoteOrder.length);
          }
        }
        continue;
      }

      const hStart = ctx.headings.length;
      const fnStart = ctx.footnoteOrder.length;
      const html = parseBlocks(blockText, ctx);
      const blockHeadings = ctx.headings.slice(hStart);
      const blockFootnotes = ctx.footnoteOrder.slice(fnStart);

      if (!node) {
        node = document.createElement('div');
        node.className = 'lmd-stream-block';
        if (this.isStreaming) {
          node.classList.add('is-entering');
        }
        if (this.footnoteNode) {
          this.container.insertBefore(node, this.footnoteNode);
        } else {
          this.container.appendChild(node);
        }
        this.blockNodes.push(node);
      }

      this.blockMeta[i] = { key, headings: blockHeadings, footnoteIds: blockFootnotes };
      node.setAttribute('data-block-hash', key);
      node.classList.toggle('is-active-tail', streamingFlag && this.options.showCaret);
      node.innerHTML = html;
      updatedNodes.push(node);
    }

    // Ensure caret class is cleared on non-tail nodes
    for (let i = 0; i < this.blockNodes.length; i++) {
      const shouldHaveCaret = this.isStreaming && !isFinal && this.options.showCaret && i === this.blockNodes.length - 1;
      this.blockNodes[i].classList.toggle('is-active-tail', shouldHaveCaret);
    }

    // Reconcile Footnotes footer section if footnotes were cited
    if (ctx.footnoteOrder.length > 0) {
      const fnHtml = renderFootnotesSection(ctx);
      const fnHash = hashString(fnHtml);
      if (!this.footnoteNode) {
        this.footnoteNode = document.createElement('div');
        this.footnoteNode.className = 'lmd-stream-footnotes';
        this.container.appendChild(this.footnoteNode);
      }
      if (this.footnoteNode.getAttribute('data-block-hash') !== fnHash) {
        this.footnoteNode.setAttribute('data-block-hash', fnHash);
        this.footnoteNode.innerHTML = fnHtml;
      }
    } else if (this.footnoteNode) {
      this.footnoteNode.remove();
      this.footnoteNode = null;
    }

    // Hydrate only updated nodes (KaTeX, Mermaid, tab indicators) — zero flicker on completed blocks!
    for (const node of updatedNodes) {
      this.engine.hydrateBlock(node, { theme });
      hydrateMath(node, this.engine.options);
      hydrateMermaid(node, { ...this.engine.options, theme });
    }

    // Auto-scroll gently if enabled and user is near bottom
    if (this.options.autoScroll) {
      const scroller = this.options.scrollContainer || this.container.parentElement;
      if (scroller) {
        const distFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
        if (distFromBottom < 180) {
          scroller.scrollTop = scroller.scrollHeight;
        }
      }
    }

    if (typeof this.options.onUpdate === 'function') {
      this.options.onUpdate({
        headings: ctx.headings,
        blockCount: blocks.length,
        isStreaming: this.isStreaming && !isFinal,
      });
    }
  }
}
