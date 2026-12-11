import { readFileSync, writeFileSync } from 'node:fs';

// Strip invisible zero-width formatting chars (e.g. U+200B in prosemirror-model JSDoc: "_n_\u200Bth")
// so Hermes Plugin Guard does not flag bundled JSDoc comments as `invisible_unicode` (HIGH).
const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

for (const file of ['desktop/plugin.js', 'runtime/yjs-codec.mjs']) {
  const src = readFileSync(file, 'utf8');
  const cleaned = src.replace(INVISIBLE_RE, '');
  if (cleaned !== src) {
    writeFileSync(file, cleaned, 'utf8');
  }
}
