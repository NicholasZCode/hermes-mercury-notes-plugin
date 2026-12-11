import { Extension, type Command } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    notesIndent: { indentNotes: () => ReturnType; outdentNotes: () => ReturnType };
  }
}

const textTypes = ['paragraph', 'heading'];
const level = (node: PMNode) => Number(node.attrs.indent) || 0;
export type OutlineGroup = { header: number; children: { from: number; to: number }[] };

export function outlineGroups(doc: PMNode): OutlineGroup[] {
  const groups: OutlineGroup[] = [];
  function visit(parent: PMNode, start: number) {
    const children: { node: PMNode; pos: number }[] = [];
    parent.forEach((node, offset) => children.push({ node, pos: start + offset }));
    if (['listItem', 'taskItem'].includes(parent.type.name) && children.length > 1 && children[0].node.isTextblock) {
      groups.push({
        header: children[0].pos,
        children: children.slice(1).map(({ node, pos }) => ({ from: pos, to: pos + node.nodeSize })),
      });
    }
    children.forEach(({ node, pos }, index) => {
      if (textTypes.includes(node.type.name)) {
        const nested = [];
        for (let next = index + 1; next < children.length && level(children[next].node) > level(node); next++) {
          const child = children[next];
          nested.push({ from: child.pos, to: child.pos + child.node.nodeSize });
        }
        if (nested.length && !groups.some(group => group.header === pos)) {
          groups.push({ header: pos, children: nested });
        }
      }
      if (!node.isLeaf) visit(node, pos + 1);
    });
  }
  visit(doc, 0);
  return groups;
}

const foldKey = new PluginKey<Set<number>>('notesOutline');

export const NotesOutline = Extension.create({
  name: 'notesOutline',
  addGlobalAttributes() {
    return [
      {
        types: textTypes,
        attributes: {
          indent: {
            default: 0,
            validate: (value: unknown) => {
              if (!Number.isInteger(value) || Number(value) < 0 || Number(value) > 12) {
                throw new Error('Invalid Notes indentation');
              }
            },
            parseHTML: element => Math.max(0, Math.min(12, Number(element.getAttribute('data-notes-indent')) || 0)),
            renderHTML: attributes =>
              attributes.indent
                ? { 'data-notes-indent': attributes.indent, style: `margin-left: ${attributes.indent * 24}px` }
                : {},
          },
        },
      },
    ];
  },
  addCommands() {
    const change =
      (delta: number): Command =>
      ({ editor, state, tr, dispatch, commands }) => {
        if (editor.isActive('listItem') || editor.isActive('taskItem')) {
          const type = editor.isActive('taskItem') ? 'taskItem' : 'listItem';
          return delta > 0 ? commands.sinkListItem(type) : commands.liftListItem(type);
        }
        let changed = false;
        state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
          if (!textTypes.includes(node.type.name)) return;
          const indent = Math.max(0, Math.min(12, level(node) + delta));
          if (indent !== level(node)) {
            if (dispatch) tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent });
            changed = true;
          }
        });
        return changed;
      };
    return { indentNotes: () => change(1), outdentNotes: () => change(-1) };
  },
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        this.editor.commands.indentNotes();
        return true;
      },
      'Shift-Tab': () => {
        this.editor.commands.outdentNotes();
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    if (typeof document === 'undefined') return [];
    return [
      new Plugin<Set<number>>({
        key: foldKey,
        state: {
          init: () => new Set(),
          apply(tr, previous) {
            const next = new Set(
              [...previous].flatMap(pos => {
                const mapped = tr.mapping.mapResult(pos, 1);
                return mapped.deleted ? [] : [mapped.pos];
              }),
            );
            const toggle = tr.getMeta(foldKey) as number | undefined;
            if (toggle !== undefined) {
              if (next.has(toggle)) next.delete(toggle);
              else next.add(toggle);
            }
            const groups = outlineGroups(tr.doc);
            for (const pos of next) if (!groups.some(group => group.header === pos)) next.delete(pos);
            if (tr.selectionSet) {
              for (const group of groups) {
                if (group.children.some(child => tr.selection.from < child.to && tr.selection.to > child.from)) {
                  next.delete(group.header);
                }
              }
            }
            return next;
          },
        },
        props: {
          decorations(state) {
            const collapsed = foldKey.getState(state) ?? new Set<number>();
            const decorations: Decoration[] = [];
            for (const group of outlineGroups(state.doc)) {
              const closed = collapsed.has(group.header);
              const header = state.doc.nodeAt(group.header)!;
              decorations.push(Decoration.node(group.header, group.header + header.nodeSize, { class: 'mn-outline-header' }));
              decorations.push(
                Decoration.widget(
                  group.header + 1,
                  view => {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'mn-outline-toggle';
                    button.contentEditable = 'false';
                    button.textContent = closed ? '▸' : '▾';
                    button.setAttribute('aria-label', `${closed ? 'Expand' : 'Collapse'} nested content`);
                    button.setAttribute('aria-expanded', String(!closed));
                    button.onmousedown = event => event.preventDefault();
                    button.onclick = event => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (event.detail > 1) return;
                      const tr = view.state.tr;
                      const current = outlineGroups(tr.doc).find(item => item.header === group.header);
                      if (!current) return;
                      if (
                        !foldKey.getState(view.state)?.has(group.header) &&
                        current.children.some(child => tr.selection.from < child.to && tr.selection.to > child.from)
                      ) {
                        tr.setSelection(TextSelection.create(tr.doc, group.header + 1));
                      }
                      view.dispatch(tr.setMeta(foldKey, group.header).setMeta('addToHistory', false));
                    };
                    return button;
                  },
                  { key: `fold-${group.header}-${closed}`, side: -1, ignoreSelection: true, stopEvent: () => true },
                ),
              );
              if (closed) {
                for (const child of group.children) {
                  decorations.push(Decoration.node(child.from, child.to, { class: 'mn-outline-hidden' }));
                }
              }
            }
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
