const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pages = ['index.html', 'noui/index.html'];
const load = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function inlineScripts(html) {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}

for (const page of pages) {
  const html = load(page);
  const scripts = inlineScripts(html).join('\n');

  test(`${page}: inline script is syntactically valid`, () => {
    assert.ok(scripts.length > 0);
    new vm.Script(scripts);
  });

  test(`${page}: every id the script looks up exists exactly once`, () => {
    const wanted = new Set();
    for (const m of scripts.matchAll(/getElementById\('([\w-]+)'\)/g)) wanted.add(m[1]);
    for (const m of scripts.matchAll(/querySelector\('#([\w-]+)/g)) wanted.add(m[1]);
    assert.ok(wanted.size >= 6);
    for (const id of wanted) {
      const count = (html.match(new RegExp(`\\sid=["']${id}["']`, 'g')) || []).length;
      assert.strictEqual(count, 1, `#${id} appears ${count} times`);
    }
  });

  test(`${page}: all six digit columns have a .digit-mask with a span`, () => {
    for (const id of ['hour-tens', 'hour-units', 'min-tens', 'min-units', 'sec-tens', 'sec-units']) {
      const re = new RegExp(`id=["']${id}["'][^>]*>[\\s\\S]*?<div class="digit-mask">\\s*<span`);
      assert.match(html, re, `${id} markup`);
    }
  });
}

test('index.html has the controls the click handlers bind to', () => {
  const html = load('index.html');
  for (const id of ['format-toggle', 'anim-toggle', 'mode-toggle', 'stopwatch-toggle', 'stopwatch-reset', 'stopwatch-time']) {
    assert.match(html, new RegExp(`id=["']${id}["']`));
  }
  assert.match(html, /class="controls/);
});
