import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import test from 'node:test';

const codecPath = resolve('runtime/yjs-codec.mjs');

function callCodec(payload) {
  const out = execFileSync(process.execPath, [codecPath], {
    input: JSON.stringify(payload),
    encoding: 'utf-8',
  });
  return JSON.parse(out);
}

test('yjs-codec rich round-trip: markdown -> decode -> table_add_row -> replace_text with marks -> move_blocks', () => {
  const initialMd = [
    '# Home & Ideas',
    '',
    'This is ==highlighted== and **bold**.',
    '',
    '- [x] Compare quotes',
    '- [ ] Call electrician',
    '',
    '| Item | Cost |',
    '| --- | --- |',
    '| Lumber | $2,400 |',
    '',
    '<details>',
    '<summary>Notes</summary>',
    'Hidden detail line.',
    '</details>',
  ].join('\n');

  const created = callCodec({
    cmd: 'edit',
    update: '',
    operation: { action: 'set_document', markdown: initialMd },
  });
  assert.equal(created.ok, true);
  assert.ok(created.update.length > 10);
  assert.equal(created.blockCount, 5);
  assert.equal(created.blocks[3].type, 'table');
  assert.equal(created.blocks[4].type, 'details');

  // Add a row to the table with bold + highlight marks
  const withRow = callCodec({
    cmd: 'edit',
    update: created.update,
    operation: {
      action: 'table_add_row',
      blockIndex: 3,
      cells: ['Lighting', '$650'],
      marks: { bold: true, highlight: '#ffe066' },
    },
  });
  assert.equal(withRow.ok, true);
  assert.match(withRow.markdown, /Lighting/);
  assert.match(withRow.markdown, /\$650/);

  // Apply incremental update to verify Yjs continuity
  const decoded = callCodec({ cmd: 'decode', update: created.update });
  assert.equal(decoded.ok, true);
  assert.match(decoded.text, /Home & Ideas/);

  // Replace text with custom color mark
  const replaced = callCodec({
    cmd: 'edit',
    update: created.update,
    operation: {
      action: 'replace_text',
      find: 'Compare quotes',
      replace: 'Compare cedar quotes',
      marks: { color: '#4f7cff' },
    },
  });
  assert.equal(replaced.ok, true);
  assert.match(replaced.markdown, /Compare cedar quotes/);

  // Move block 4 (details) before block 1
  const moved = callCodec({
    cmd: 'edit',
    update: created.update,
    operation: { action: 'move_blocks', startIndex: 4, endIndex: 4, targetIndex: 1 },
  });
  assert.equal(moved.ok, true);
  assert.equal(moved.blocks[1].type, 'details');
});
