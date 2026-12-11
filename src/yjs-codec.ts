/**
 * Schema-exact TipTap + Yjs codec for Mercury Notes agent tools.
 *
 * Reads a JSON request from stdin and writes a JSON response to stdout:
 *   { "cmd": "decode", "update": "<base64>" }
 *   { "cmd": "edit",   "update": "<base64>", "operation": { ... } }
 */

import * as Y from 'yjs';
import { initProseMirrorDoc, prosemirrorToYXmlFragment } from '@tiptap/y-tiptap';
import { Node as PMNode } from '@tiptap/pm/model';
import type { JSONContent } from '@tiptap/core';
import { notesSchema } from './notes/editor-schema';
import { markdown as toMarkdown } from './notes/export';

function b64ToBytes(b64: string): Uint8Array {
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

function bytesToB64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function parseInlineMarkdown(text: string): JSONContent[] {
  if (!text) return [];
  const nodes: JSONContent[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|~~[^~]+~~|==[^=]+==|`[^`]+`|\[[^\]]+\]\([^)]+\)|_[^_]+_|\*[^*]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) {
      nodes.push({ type: 'text', text: text.slice(last, match.index) });
    }
    const tok = match[0];
    if (tok.startsWith('**') && tok.endsWith('**')) {
      nodes.push({ type: 'text', text: tok.slice(2, -2), marks: [{ type: 'bold' }] });
    } else if (tok.startsWith('~~') && tok.endsWith('~~')) {
      nodes.push({ type: 'text', text: tok.slice(2, -2), marks: [{ type: 'strike' }] });
    } else if (tok.startsWith('==') && tok.endsWith('==')) {
      nodes.push({
        type: 'text',
        text: tok.slice(2, -2),
        marks: [{ type: 'highlight', attrs: { color: '#ffe066' } }],
      });
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      nodes.push({ type: 'text', text: tok.slice(1, -1), marks: [{ type: 'code' }] });
    } else if (tok.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(tok);
      if (m) {
        nodes.push({ type: 'text', text: m[1], marks: [{ type: 'link', attrs: { href: m[2] } }] });
      } else {
        nodes.push({ type: 'text', text: tok });
      }
    } else if ((tok.startsWith('_') && tok.endsWith('_')) || (tok.startsWith('*') && tok.endsWith('*'))) {
      nodes.push({ type: 'text', text: tok.slice(1, -1), marks: [{ type: 'italic' }] });
    } else {
      nodes.push({ type: 'text', text: tok });
    }
    last = match.index + tok.length;
  }
  if (last < text.length) {
    nodes.push({ type: 'text', text: text.slice(last) });
  }
  return nodes;
}

function paragraphNode(text: string): JSONContent {
  const inline = parseInlineMarkdown(text);
  return inline.length ? { type: 'paragraph', content: inline } : { type: 'paragraph' };
}

export function markdownToBlocks(md: string): JSONContent[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks: JSONContent[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fence = /^```(\w*)\s*$/.exec(line.trim());
    if (fence) {
      const lang = fence[1] || null;
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({
        type: 'codeBlock',
        attrs: lang ? { language: lang } : {},
        content: codeLines.length ? [{ type: 'text', text: codeLines.join('\n') }] : [],
      });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      blocks.push({ type: 'horizontalRule' });
      i++;
      continue;
    }

    // Heading
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        attrs: { level: Math.min(6, heading[1].length) },
        content: parseInlineMarkdown(heading[2].trim()),
      });
      i++;
      continue;
    }

    // Collapsible <details> block
    if (/^<details>\s*$/i.test(line.trim())) {
      i++;
      let summary = 'Details';
      const innerLines: string[] = [];
      while (i < lines.length && !/^<\/details>\s*$/i.test(lines[i].trim())) {
        const sumMatch = /^<summary>(.*)<\/summary>\s*$/i.exec(lines[i].trim());
        if (sumMatch) {
          summary = sumMatch[1].trim() || 'Details';
        } else {
          innerLines.push(lines[i]);
        }
        i++;
      }
      if (i < lines.length) i++;
      const innerBlocks = markdownToBlocks(innerLines.join('\n'));
      blocks.push({
        type: 'details',
        content: [
          { type: 'detailsSummary', content: [{ type: 'text', text: summary }] },
          { type: 'detailsContent', content: innerBlocks.length ? innerBlocks : [{ type: 'paragraph' }] },
        ],
      });
      continue;
    }

    // Pipe table
    if (line.trim().startsWith('|') && i + 1 < lines.length && /^\|[\s:-]+\|/.test(lines[i + 1].trim())) {
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map(c => c.trim());
      const headerCells = splitRow(line);
      i += 2; // skip header + separator
      const rows: JSONContent[] = [
        {
          type: 'tableRow',
          content: headerCells.map(cell => ({
            type: 'tableHeader',
            content: [paragraphNode(cell)],
          })),
        },
      ];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = splitRow(lines[i]);
        rows.push({
          type: 'tableRow',
          content: cells.map(cell => ({
            type: 'tableCell',
            content: [paragraphNode(cell)],
          })),
        });
        i++;
      }
      blocks.push({ type: 'table', content: rows });
      continue;
    }

    // Task list
    if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const items: JSONContent[] = [];
      while (i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(lines[i])!;
        items.push({
          type: 'taskItem',
          attrs: { checked: m[1].toLowerCase() === 'x' },
          content: [paragraphNode(m[2])],
        });
        i++;
      }
      blocks.push({ type: 'taskList', content: items });
      continue;
    }

    // Bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: JSONContent[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]) && !/^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) {
        const m = /^\s*[-*]\s+(.*)$/.exec(lines[i])!;
        items.push({ type: 'listItem', content: [paragraphNode(m[1])] });
        i++;
      }
      blocks.push({ type: 'bulletList', content: items });
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: JSONContent[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const m = /^\s*\d+\.\s+(.*)$/.exec(lines[i])!;
        items.push({ type: 'listItem', content: [paragraphNode(m[1])] });
        i++;
      }
      blocks.push({ type: 'orderedList', content: items });
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const inner = markdownToBlocks(qLines.join('\n'));
      blocks.push({ type: 'blockquote', content: inner.length ? inner : [{ type: 'paragraph' }] });
      continue;
    }

    // Regular paragraph (consume consecutive non-special lines)
    const pLines: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6}\s|```|---|\*\*\*|___|>\s?|\s*[-*]\s+|\s*\d+\.\s+|\||<details>)/i.test(lines[i])
    ) {
      pLines.push(lines[i]);
      i++;
    }
    blocks.push(paragraphNode(pLines.join(' ')));
  }

  return blocks.length ? blocks : [{ type: 'paragraph' }];
}

function summarizeBlock(node: JSONContent, index: number) {
  const md = toMarkdown(node).replace(/\s+/g, ' ').trim();
  return {
    index,
    type: node.type ?? 'unknown',
    preview: md.slice(0, 140),
  };
}

function loadDocFromUpdate(updateB64: string): { ydoc: Y.Doc; json: JSONContent } {
  const ydoc = new Y.Doc();
  if (updateB64) {
    const bytes = b64ToBytes(updateB64);
    if (bytes.length > 0) Y.applyUpdate(ydoc, bytes);
  }
  const fragment = ydoc.getXmlFragment('content');
  const pm = initProseMirrorDoc(fragment, notesSchema);
  return { ydoc, json: pm.doc.toJSON() as JSONContent };
}

function applyMarksSpec(marksSpec: Record<string, unknown> | undefined): JSONContent['marks'] {
  if (!marksSpec) return undefined;
  const marks: NonNullable<JSONContent['marks']> = [];
  if (marksSpec.bold) marks.push({ type: 'bold' });
  if (marksSpec.italic) marks.push({ type: 'italic' });
  if (marksSpec.underline) marks.push({ type: 'underline' });
  if (marksSpec.strike) marks.push({ type: 'strike' });
  if (marksSpec.code) marks.push({ type: 'code' });
  if (marksSpec.highlight) {
    marks.push({
      type: 'highlight',
      attrs: { color: typeof marksSpec.highlight === 'string' ? marksSpec.highlight : '#ffe066' },
    });
  }
  if (marksSpec.color || marksSpec.fontSize) {
    const attrs: Record<string, unknown> = {};
    if (marksSpec.color) attrs.color = String(marksSpec.color);
    if (marksSpec.fontSize) attrs.fontSize = String(marksSpec.fontSize);
    marks.push({ type: 'textStyle', attrs });
  }
  if (marksSpec.link) {
    marks.push({ type: 'link', attrs: { href: String(marksSpec.link) } });
  }
  return marks.length ? marks : undefined;
}

function replaceTextInNode(
  node: JSONContent,
  find: string,
  replace: string,
  extraMarks: JSONContent['marks'],
  replaceAll: boolean,
  state: { count: number },
): JSONContent[] {
  if (node.type === 'text' && typeof node.text === 'string') {
    if (!replaceAll && state.count > 0) return [node];
    if (!node.text.includes(find)) return [node];

    const out: JSONContent[] = [];
    let remaining = node.text;
    while (remaining.includes(find) && (replaceAll || state.count === 0)) {
      const idx = remaining.indexOf(find);
      if (idx > 0) {
        out.push({ ...node, text: remaining.slice(0, idx) });
      }
      const mergedMarks = extraMarks
        ? [...(node.marks ?? []), ...extraMarks]
        : node.marks;
      if (replace.length > 0) {
        out.push(mergedMarks?.length ? { type: 'text', text: replace, marks: mergedMarks } : { type: 'text', text: replace });
      }
      state.count++;
      remaining = remaining.slice(idx + find.length);
    }
    if (remaining.length > 0) {
      out.push({ ...node, text: remaining });
    }
    return out;
  }

  if (Array.isArray(node.content)) {
    const nextContent: JSONContent[] = [];
    for (const child of node.content) {
      nextContent.push(...replaceTextInNode(child, find, replace, extraMarks, replaceAll, state));
    }
    return [{ ...node, content: nextContent }];
  }
  return [node];
}

function resolveIncomingBlocks(op: Record<string, unknown>): JSONContent[] {
  if (Array.isArray(op.blocks) && op.blocks.length > 0) {
    return op.blocks as JSONContent[];
  }
  if (typeof op.markdown === 'string') {
    return markdownToBlocks(op.markdown);
  }
  throw new Error('Operation requires either "markdown" (string) or "blocks" (TipTap JSON array).');
}

function runEdit(updateB64: string, op: Record<string, unknown>) {
  const { ydoc, json } = loadDocFromUpdate(updateB64);
  const beforeVector = Y.encodeStateVector(ydoc);
  const currentBlocks: JSONContent[] = Array.isArray(json.content) ? [...json.content] : [{ type: 'paragraph' }];
  const action = String(op.action || '');
  let nextBlocks: JSONContent[] = currentBlocks;

  if (action === 'append') {
    const incoming = resolveIncomingBlocks(op);
    const isOnlyEmptyPara =
      currentBlocks.length === 1 &&
      currentBlocks[0].type === 'paragraph' &&
      (!currentBlocks[0].content || currentBlocks[0].content.length === 0);
    nextBlocks = isOnlyEmptyPara ? incoming : [...currentBlocks, ...incoming];
  } else if (action === 'insert_before') {
    const idx = Number(op.blockIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx > currentBlocks.length) {
      throw new Error(`Invalid blockIndex ${idx} (0..${currentBlocks.length})`);
    }
    const incoming = resolveIncomingBlocks(op);
    nextBlocks = [...currentBlocks.slice(0, idx), ...incoming, ...currentBlocks.slice(idx)];
  } else if (action === 'replace_block') {
    const idx = Number(op.blockIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= currentBlocks.length) {
      throw new Error(`Invalid blockIndex ${idx} (0..${currentBlocks.length - 1})`);
    }
    const incoming = resolveIncomingBlocks(op);
    nextBlocks = [...currentBlocks.slice(0, idx), ...incoming, ...currentBlocks.slice(idx + 1)];
  } else if (action === 'delete_blocks') {
    const start = Number(op.startIndex);
    const end = op.endIndex !== undefined ? Number(op.endIndex) : start;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end >= currentBlocks.length) {
      throw new Error(`Invalid delete range ${start}..${end}`);
    }
    nextBlocks = [...currentBlocks.slice(0, start), ...currentBlocks.slice(end + 1)];
    if (!nextBlocks.length) nextBlocks = [{ type: 'paragraph' }];
  } else if (action === 'move_blocks') {
    const start = Number(op.startIndex);
    const end = op.endIndex !== undefined ? Number(op.endIndex) : start;
    const target = Number(op.targetIndex);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end >= currentBlocks.length) {
      throw new Error(`Invalid move range ${start}..${end}`);
    }
    if (!Number.isInteger(target) || target < 0 || target > currentBlocks.length) {
      throw new Error(`Invalid targetIndex ${target}`);
    }
    const slice = currentBlocks.slice(start, end + 1);
    const rest = [...currentBlocks.slice(0, start), ...currentBlocks.slice(end + 1)];
    const adjusted = target > end ? target - slice.length : target > start ? start : target;
    nextBlocks = [...rest.slice(0, adjusted), ...slice, ...rest.slice(adjusted)];
  } else if (action === 'replace_text') {
    const find = String(op.find ?? '');
    if (!find) throw new Error('replace_text requires non-empty "find".');
    const replace = String(op.replace ?? '');
    const replaceAll = Boolean(op.replaceAll);
    const extraMarks = applyMarksSpec(op.marks as Record<string, unknown> | undefined);
    const state = { count: 0 };
    const updated = replaceTextInNode(
      { type: 'doc', content: currentBlocks },
      find,
      replace,
      extraMarks,
      replaceAll,
      state,
    )[0];
    if (state.count === 0) {
      throw new Error(`Text not found in page: ${JSON.stringify(find)}`);
    }
    nextBlocks = (updated.content ?? [{ type: 'paragraph' }]) as JSONContent[];
  } else if (action === 'table_add_row') {
    const idx = Number(op.blockIndex);
    const cells = op.cells;
    if (!Number.isInteger(idx) || idx < 0 || idx >= currentBlocks.length || currentBlocks[idx].type !== 'table') {
      throw new Error(`Block ${idx} is not a table.`);
    }
    if (!Array.isArray(cells) || !cells.length) {
      throw new Error('table_add_row requires non-empty "cells" array.');
    }
    const table = structuredClone(currentBlocks[idx]);
    const rowMarks = applyMarksSpec(op.marks as Record<string, unknown> | undefined);
    const newRow: JSONContent = {
      type: 'tableRow',
      content: cells.map(c => {
        const inline = parseInlineMarkdown(String(c));
        const marked =
          rowMarks && inline.length
            ? inline.map(n => (n.type === 'text' ? { ...n, marks: [...(n.marks ?? []), ...rowMarks] } : n))
            : inline;
        return {
          type: 'tableCell',
          content: [marked.length ? { type: 'paragraph', content: marked } : { type: 'paragraph' }],
        };
      }),
    };
    table.content = [...(table.content ?? []), newRow];
    nextBlocks = [...currentBlocks.slice(0, idx), table, ...currentBlocks.slice(idx + 1)];
  } else if (action === 'table_update_cell') {
    const idx = Number(op.blockIndex);
    const rowIdx = Number(op.rowIndex);
    const colIdx = Number(op.colIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= currentBlocks.length || currentBlocks[idx].type !== 'table') {
      throw new Error(`Block ${idx} is not a table.`);
    }
    const table = structuredClone(currentBlocks[idx]);
    const rows = table.content ?? [];
    if (rowIdx < 0 || rowIdx >= rows.length) throw new Error(`Invalid rowIndex ${rowIdx}`);
    const rowCells = rows[rowIdx].content ?? [];
    if (colIdx < 0 || colIdx >= rowCells.length) throw new Error(`Invalid colIndex ${colIdx}`);
    const cellMarks = applyMarksSpec(op.marks as Record<string, unknown> | undefined);
    const inline = parseInlineMarkdown(String(op.text ?? ''));
    const marked =
      cellMarks && inline.length
        ? inline.map(n => (n.type === 'text' ? { ...n, marks: [...(n.marks ?? []), ...cellMarks] } : n))
        : inline;
    rowCells[colIdx].content = [marked.length ? { type: 'paragraph', content: marked } : { type: 'paragraph' }];
    nextBlocks = [...currentBlocks.slice(0, idx), table, ...currentBlocks.slice(idx + 1)];
  } else if (action === 'set_document') {
    nextBlocks = resolveIncomingBlocks(op);
  } else {
    throw new Error(`Unsupported edit action: ${action}`);
  }

  // Validate against Mercury's exact TipTap ProseMirror schema!
  const nextDocJson: JSONContent = { type: 'doc', content: nextBlocks };
  const pmDoc = PMNode.fromJSON(notesSchema, nextDocJson);
  pmDoc.check();

  // Apply cleanly inside a single Yjs transaction.
  const fragment = ydoc.getXmlFragment('content');
  ydoc.transact(() => {
    if (fragment.length > 0) fragment.delete(0, fragment.length);
    prosemirrorToYXmlFragment(pmDoc, fragment);
  });

  const delta = Y.encodeStateAsUpdate(ydoc, beforeVector);
  const vector = Y.encodeStateVector(ydoc);
  const finalJson = pmDoc.toJSON() as JSONContent;
  const finalBlocks = (finalJson.content ?? []).map((b, i) => summarizeBlock(b, i));

  return {
    update: bytesToB64(delta),
    vector: bytesToB64(vector),
    markdown: toMarkdown(finalJson).trim(),
    blockCount: finalBlocks.length,
    blocks: finalBlocks,
  };
}

function runDecode(updateB64: string) {
  const { json } = loadDocFromUpdate(updateB64);
  const blocks = (json.content ?? []).map((b, i) => summarizeBlock(b, i));
  const md = toMarkdown(json).trim();
  const pmDoc = PMNode.fromJSON(notesSchema, json);
  const text = pmDoc.textBetween(0, pmDoc.content.size, '\n', ' ').trim();
  return {
    markdown: md,
    text,
    blockCount: blocks.length,
    blocks,
    json,
  };
}

function runMerge(existingB64: string, incomingB64: string, clientVectorB64: string) {
  const ydoc = new Y.Doc();
  try {
    if (existingB64) {
      const ex = b64ToBytes(existingB64);
      if (ex.length > 0) Y.applyUpdate(ydoc, ex);
    }
    if (incomingB64) {
      const inc = b64ToBytes(incomingB64);
      if (inc.length > 0) Y.applyUpdate(ydoc, inc);
    }
    const state = Y.encodeStateAsUpdate(ydoc);
    const vector = Y.encodeStateVector(ydoc);
    let diff: Uint8Array;
    if (clientVectorB64) {
      try {
        diff = Y.encodeStateAsUpdate(ydoc, b64ToBytes(clientVectorB64));
      } catch {
        diff = state;
      }
    } else {
      diff = state;
    }
    return {
      state: bytesToB64(state),
      update: bytesToB64(diff),
      vector: bytesToB64(vector),
    };
  } finally {
    ydoc.destroy();
  }
}

// CLI entrypoint (reads JSON from stdin, writes JSON to stdout)
async function main() {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const input = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as {
    cmd: 'decode' | 'edit' | 'merge';
    update?: string;
    incoming?: string;
    vector?: string;
    operation?: Record<string, unknown>;
  };
  const result =
    input.cmd === 'decode'
      ? runDecode(input.update ?? '')
      : input.cmd === 'merge'
        ? runMerge(input.update ?? '', input.incoming ?? '', input.vector ?? '')
        : runEdit(input.update ?? '', input.operation ?? {});
  process.stdout.write(JSON.stringify({ ok: true, ...result }));
}

main().catch(err => {
  process.stdout.write(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  process.exitCode = 1;
});
