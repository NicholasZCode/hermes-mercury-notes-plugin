import type { Editor } from '@tiptap/core';
import { useState } from 'react';

interface Props {
  editor: Editor;
  onClose: () => void;
}

export function FindReplaceBar({ editor, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [status, setStatus] = useState('');

  const findNext = () => {
    if (!query) return;
    const text = editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n', ' ');
    const lower = text.toLowerCase();
    const q = query.toLowerCase();
    const matches: { from: number; to: number }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      const hay = node.text.toLowerCase();
      let offset = 0;
      while (offset < hay.length) {
        const hit = hay.indexOf(q, offset);
        if (hit === -1) break;
        matches.push({ from: pos + hit, to: pos + hit + query.length });
        offset = hit + Math.max(1, query.length);
      }
    });
    if (!matches.length) {
      setStatus(lower.includes(q) ? 'Match spans formatting' : 'No matches');
      return;
    }
    const curTo = editor.state.selection.to;
    const next = matches.find(m => m.from >= curTo) ?? matches[0];
    editor.chain().focus().setTextSelection(next).scrollIntoView().run();
    const idx = matches.indexOf(next) + 1;
    setStatus(`${idx} / ${matches.length}`);
  };

  const replaceCurrent = () => {
    if (!query) return;
    const { from, to } = editor.state.selection;
    const selected = editor.state.doc.textBetween(from, to);
    if (selected.toLowerCase() === query.toLowerCase()) {
      editor.chain().focus().insertContentAt({ from, to }, replacement).run();
    }
    findNext();
  };

  return (
    <div className="mn-find-bar" role="search" aria-label="Find and replace">
      <input
        className="mn-input"
        placeholder="Find in page…"
        value={query}
        autoFocus
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') findNext();
          if (e.key === 'Escape') onClose();
        }}
      />
      <input
        className="mn-input"
        placeholder="Replace with…"
        value={replacement}
        onChange={e => setReplacement(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') replaceCurrent();
          if (e.key === 'Escape') onClose();
        }}
      />
      <button type="button" className="mn-tb-btn" onClick={findNext}>
        Next
      </button>
      <button type="button" className="mn-tb-btn" onClick={replaceCurrent}>
        Replace
      </button>
      {status && <span className="mn-muted">{status}</span>}
      <button type="button" className="mn-tb-btn" aria-label="Close find bar" onClick={onClose}>
        ×
      </button>
    </div>
  );
}
