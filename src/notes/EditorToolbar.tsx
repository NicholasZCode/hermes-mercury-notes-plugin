import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useState } from 'react';

const ICON_PATHS: Record<string, string> = {
  undo: 'M3 7v6h6M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13',
  redo: 'M21 7v6h-6M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7',
  bold: 'M7 4h6a4 4 0 0 1 0 8H7m0-8v16h7a4 4 0 0 0 0-8H7',
  italic: 'M10 4h8M6 20h8M14 4l-4 16',
  underline: 'M6 4v7a6 6 0 0 0 12 0V4M4 21h16',
  strike: 'M17 6c-2-4-11-3-11 2 0 6 12 2 12 8 0 5-10 6-12 1M3 12h18',
  code: 'm8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16',
  bullet: 'M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1',
  numbered: 'M9 6h12M9 12h12M9 18h12M3 3h1v6M2 9h4M2 15c0-3 4-3 4-1 0 2-4 3-4 6h4',
  task: 'M9 5h12M9 12h12M9 19h12M2 11l2 2 3-4M2 3h3v3H2zM2 17h3v3H2z',
  outdent: 'M10 5h11M10 12h11M10 19h11m-4-12-4 5 4 5',
  indent: 'M10 5h11M10 12h11M10 19h11M3 7l4 5-4 5',
  heading: 'M4 5v14M13 5v14M4 12h9M17 11l2-2v10M17 19h4',
};

function SvgIcon({ name }: { name: string }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

const FONT_SIZES = [12, 14, 15, 16, 18, 20, 24, 30, 36];

interface Props {
  editor: Editor;
  onUpload: () => void;
}

export function EditorToolbar({ editor, onUpload }: Props) {
  const [menu, setMenu] = useState<'size' | 'insert' | 'align' | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const currentSize = String(editor.getAttributes('textStyle').fontSize ?? '16px').replace('px', '');

  const iconBtn = (label: string, icon: string, action: () => unknown, active = false, disabled = false) => (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      className={`mn-fmt-btn${active ? ' mn-active' : ''}`}
      onMouseDown={e => e.preventDefault()}
      onClick={() => {
        action();
        setMenu(null);
      }}
    >
      <SvgIcon name={icon} />
    </button>
  );

  return (
    <div className="mn-toolbar-wrap" ref={wrapRef}>
      <div className="mn-toolbar" role="toolbar" aria-label="Text formatting">
        {iconBtn('Undo (Ctrl+Z)', 'undo', () => editor.chain().focus().undo().run(), false, !editor.can().undo())}
        {iconBtn('Redo (Ctrl+Y)', 'redo', () => editor.chain().focus().redo().run(), false, !editor.can().redo())}
        <span className="mn-fmt-sep" />

        <button
          type="button"
          className={`mn-fmt-text-btn${menu === 'size' ? ' mn-active' : ''}`}
          title="Font size"
          onMouseDown={e => e.preventDefault()}
          onClick={() => setMenu(m => (m === 'size' ? null : 'size'))}
        >
          {currentSize} ▾
        </button>

        {iconBtn('Heading 1', 'heading', () => editor.chain().focus().toggleHeading({ level: 1 }).run(), editor.isActive('heading', { level: 1 }))}
        <button
          type="button"
          title="Heading 2"
          aria-pressed={editor.isActive('heading', { level: 2 })}
          className={`mn-fmt-text-btn${editor.isActive('heading', { level: 2 }) ? ' mn-active' : ''}`}
          onMouseDown={e => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          H2
        </button>

        <span className="mn-tb-sep" />
        {iconBtn('Bold', 'bold', () => editor.chain().focus().toggleBold().run(), editor.isActive('bold'))}
        {iconBtn('Italic', 'italic', () => editor.chain().focus().toggleItalic().run(), editor.isActive('italic'))}
        {iconBtn('Underline', 'underline', () => editor.chain().focus().toggleUnderline().run(), editor.isActive('underline'))}
        {iconBtn('Strikethrough', 'strike', () => editor.chain().focus().toggleStrike().run(), editor.isActive('strike'))}
        {iconBtn('Inline code', 'code', () => editor.chain().focus().toggleCode().run(), editor.isActive('code'))}

        <label className="mn-fmt-btn mn-color-btn" title="Text color">
          <span className="mn-color-letter" style={{ borderBottomColor: editor.getAttributes('textStyle').color ?? 'currentColor' }}>
            A
          </span>
          <input
            type="color"
            aria-label="Text color"
            value={editor.getAttributes('textStyle').color ?? '#608dff'}
            onChange={e => editor.chain().focus().setColor(e.target.value).run()}
          />
        </label>

        <button
          type="button"
          title="Highlight"
          aria-label="Highlight"
          aria-pressed={editor.isActive('highlight')}
          className={`mn-fmt-btn${editor.isActive('highlight') ? ' mn-active' : ''}`}
          onMouseDown={e => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleHighlight({ color: '#ffe066' }).run()}
        >
          <mark className="mn-hl-chip">H</mark>
        </button>

        <span className="mn-tb-sep" />
        {iconBtn('Bullet list', 'bullet', () => editor.chain().focus().toggleBulletList().run(), editor.isActive('bulletList'))}
        {iconBtn('Numbered list', 'numbered', () => editor.chain().focus().toggleOrderedList().run(), editor.isActive('orderedList'))}
        {iconBtn('Checklist', 'task', () => editor.chain().focus().toggleTaskList().run(), editor.isActive('taskList'))}
        {iconBtn('Outdent', 'outdent', () => editor.chain().focus().outdentNotes().run())}
        {iconBtn('Indent', 'indent', () => editor.chain().focus().indentNotes().run())}

        <span className="mn-tb-sep" />
        <button
          type="button"
          className={`mn-fmt-text-btn${menu === 'align' ? ' mn-active' : ''}`}
          onMouseDown={e => e.preventDefault()}
          onClick={() => setMenu(m => (m === 'align' ? null : 'align'))}
        >
          Align ▾
        </button>
        <button
          type="button"
          className={`mn-fmt-text-btn${menu === 'insert' ? ' mn-active' : ''}`}
          onMouseDown={e => e.preventDefault()}
          onClick={() => setMenu(m => (m === 'insert' ? null : 'insert'))}
        >
          Insert ▾
        </button>
      </div>

      {menu === 'size' && (
        <div className="mn-toolbar-menu">
          {FONT_SIZES.map(size => (
            <button
              key={size}
              type="button"
              className={`mn-menu-pill${currentSize === String(size) ? ' mn-active' : ''}`}
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().setFontSize(`${size}px`).run();
                setMenu(null);
              }}
            >
              {size}px
            </button>
          ))}
        </div>
      )}

      {menu === 'align' && (
        <div className="mn-toolbar-menu">
          {(['left', 'center', 'right', 'justify'] as const).map(align => (
            <button
              key={align}
              type="button"
              className="mn-menu-pill"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().setTextAlign(align).run();
                setMenu(null);
              }}
            >
              {align[0].toUpperCase() + align.slice(1)}
            </button>
          ))}
        </div>
      )}

      {menu === 'insert' && (
        <div className="mn-toolbar-menu">
          <button type="button" className="mn-menu-pill" onMouseDown={e => e.preventDefault()} onClick={() => { editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); setMenu(null); }}>Table</button>
          <button type="button" className="mn-menu-pill" onMouseDown={e => e.preventDefault()} onClick={() => { onUpload(); setMenu(null); }}>Image / File</button>
          <button type="button" className="mn-menu-pill" onMouseDown={e => e.preventDefault()} onClick={() => { editor.chain().focus().toggleBlockquote().run(); setMenu(null); }}>Block quote</button>
          <button type="button" className="mn-menu-pill" onMouseDown={e => e.preventDefault()} onClick={() => { editor.chain().focus().setHorizontalRule().run(); setMenu(null); }}>Divider</button>
          <button type="button" className="mn-menu-pill" onMouseDown={e => e.preventDefault()} onClick={() => { editor.chain().focus().toggleCodeBlock().run(); setMenu(null); }}>Code block</button>
          <button
            type="button"
            className="mn-menu-pill"
            onMouseDown={e => e.preventDefault()}
            onClick={() => {
              editor.chain().focus().insertContent({
                type: 'details',
                content: [
                  { type: 'detailsSummary', content: [{ type: 'text', text: 'Details' }] },
                  { type: 'detailsContent', content: [{ type: 'paragraph' }] },
                ],
              }).run();
              setMenu(null);
            }}
          >
            Collapsible toggle
          </button>
          {editor.isActive('table') && (
            <>
              <span className="mn-tb-sep" />
              <button type="button" className="mn-menu-pill" onMouseDown={e => e.preventDefault()} onClick={() => { editor.chain().focus().addRowAfter().run(); setMenu(null); }}>+ Row</button>
              <button type="button" className="mn-menu-pill" onMouseDown={e => e.preventDefault()} onClick={() => { editor.chain().focus().addColumnAfter().run(); setMenu(null); }}>+ Col</button>
              <button type="button" className="mn-menu-pill" onMouseDown={e => e.preventDefault()} onClick={() => { editor.chain().focus().deleteRow().run(); setMenu(null); }}>− Row</button>
              <button type="button" className="mn-menu-pill" onMouseDown={e => e.preventDefault()} onClick={() => { editor.chain().focus().deleteTable().run(); setMenu(null); }}>Delete table</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
