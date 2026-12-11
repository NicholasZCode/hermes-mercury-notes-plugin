import * as Y from 'yjs';
import { initProseMirrorDoc } from '@tiptap/y-tiptap';
import type { NotesApi } from '../api-adapter';
import { base64ToBytes } from './client';
import { notesSchema } from './editor-schema';
import { downloadNote, markdown } from './export';
import { itemPath } from './tree';
import type { NoteItem } from './types';

// Minimal zero-dependency ZIP archive writer (STORE method, standard CRC32).
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // STORE
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    localParts.push(local, file.data);
    centralParts.push(central);
    offset += local.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function safeSegment(name: string): string {
  return (name || 'Untitled').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'Untitled';
}

function isWithin(all: NoteItem[], id: string, ancestorId: string): boolean {
  return itemPath(all, id).some(it => it.id === ancestorId);
}

async function fetchPageMarkdown(api: NotesApi, pageId: string): Promise<string> {
  const synced = await api.syncPull(pageId, 'AA==');
  const ydoc = new Y.Doc();
  try {
    if (synced.update) Y.applyUpdate(ydoc, base64ToBytes(synced.update));
    const pm = initProseMirrorDoc(ydoc.getXmlFragment('content'), notesSchema);
    return markdown(pm.doc.toJSON()).trim();
  } finally {
    ydoc.destroy();
  }
}

export async function exportItemAsMarkdown(api: NotesApi, item: NoteItem, allLive: NoteItem[]): Promise<void> {
  const pages = allLive.filter(p => p.kind === 'page' && isWithin(allLive, p.id, item.id));
  const sections: string[] = [];
  for (const p of pages) {
    const body = await fetchPageMarkdown(api, p.id);
    sections.push(`# ${p.title}\n\n${body}`);
  }
  downloadNote(`${safeSegment(item.title)}.md`, sections.join('\n\n---\n\n'));
}

export async function exportItemAsZip(api: NotesApi, item: NoteItem, allLive: NoteItem[]): Promise<void> {
  const enc = new TextEncoder();
  const pages = allLive.filter(p => p.kind === 'page' && isWithin(allLive, p.id, item.id));
  const rootPathLen = Math.max(0, itemPath(allLive, item.id).length - 1);
  const files: { name: string; data: Uint8Array }[] = [];
  const used = new Set<string>();

  for (const p of pages) {
    const body = await fetchPageMarkdown(api, p.id);
    const relSegments = itemPath(allLive, p.id)
      .slice(rootPathLen)
      .map(seg => safeSegment(seg.title));
    let relPath = `${relSegments.join('/')}.md`;
    let suffix = 2;
    while (used.has(relPath.toLowerCase())) {
      relPath = `${relSegments.join('/')} (${suffix++}).md`;
    }
    used.add(relPath.toLowerCase());
    files.push({ name: relPath, data: enc.encode(`# ${p.title}\n\n${body}\n`) });
  }

  const zipBytes = buildZip(files);
  const url = URL.createObjectURL(new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeSegment(item.title)}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
