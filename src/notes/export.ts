import type { JSONContent } from '@tiptap/core';

export function markdown(node: JSONContent): string {
  let content = (node.content ?? []).map(markdown).join('');
  if (node.type === 'text') {
    content = node.text ?? '';
    for (const mark of node.marks ?? []) {
      if (mark.type === 'bold') content = `**${content}**`;
      if (mark.type === 'italic') content = `_${content}_`;
      if (mark.type === 'strike') content = `~~${content}~~`;
      if (mark.type === 'code') content = `\`${content}\``;
      if (mark.type === 'link') content = `[${content}](${mark.attrs?.href ?? ''})`;
    }
    return content;
  }
  if (node.type === 'paragraph') return `${content}\n\n`;
  if (node.type === 'heading') return `${'#'.repeat(Number(node.attrs?.level ?? 1))} ${content}\n\n`;
  if (node.type === 'hardBreak') return '  \n';
  if (node.type === 'horizontalRule') return '\n---\n\n';
  if (node.type === 'codeBlock') return `\n\`\`\`${node.attrs?.language ?? ''}\n${content}\n\`\`\`\n\n`;
  if (node.type === 'blockquote') {
    return (
      content
        .trim()
        .split('\n')
        .map(line => `> ${line}`)
        .join('\n') + '\n\n'
    );
  }
  if (node.type === 'listItem' || node.type === 'taskItem') {
    return `- ${node.type === 'taskItem' ? `[${node.attrs?.checked ? 'x' : ' '}] ` : ''}${content.trim()}\n`;
  }
  if (node.type === 'orderedList') {
    return (
      (node.content ?? [])
        .map((child, i) => `${i + Number(node.attrs?.start ?? 1)}. ${(child.content ?? []).map(markdown).join('').trim()}\n`)
        .join('') + '\n'
    );
  }
  if (node.type === 'image') return `![${node.attrs?.alt ?? ''}](${node.attrs?.src ?? ''})\n\n`;
  if (node.type === 'table') {
    return (
      (node.content ?? [])
        .map(
          (row, i) =>
            `| ${(row.content ?? [])
              .map(cell => markdown(cell).trim().replaceAll('\n', '<br>').replaceAll('|', '\\|'))
              .join(' | ')} |\n${i === 0 ? `| ${(row.content ?? []).map(() => '---').join(' | ')} |\n` : ''}`,
        )
        .join('') + '\n'
    );
  }
  if (node.type === 'details') return `\n<details>\n${content}\n</details>\n\n`;
  if (node.type === 'detailsSummary') return `<summary>${content}</summary>\n`;
  return content;
}

export function downloadNote(name: string, body: string, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[/\\]/g, '-');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
