'use strict';
/*
 * Build check. Run with: node tests/check.js
 * 1. Syntax check of every JS file (node --check).
 * 2. First-load size: index.html plus every script it loads. Must be under 300 KB.
 * 3. No external requests: no http(s) URLs in index.html or the JS files,
 *    no external stylesheet, font or script tags.
 * 4. Every file index.html loads exists.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const LIMIT_BYTES = 300 * 1024;
let problems = 0;

function fail(msg) {
  problems += 1;
  console.log('FAIL  ' + msg);
}
function ok(msg) {
  console.log('ok    ' + msg);
}
function kb(n) {
  return (n / 1024).toFixed(1) + ' KB';
}

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/* 1. Syntax */
const jsFiles = ['js/platform.js', 'js/logic.js', 'js/game.js', 'tests/logic.test.js', 'tests/smoke.js', 'tests/check.js'];
for (const rel of jsFiles) {
  const res = spawnSync(process.execPath, ['--check', path.join(ROOT, rel)], { encoding: 'utf8' });
  if (res.status === 0) {
    ok('syntax ' + rel);
  } else {
    fail('syntax ' + rel);
  }
}

/* 2. First-load size */
const scriptSrcs = [];
const re = /<script\s+src="([^"]+)"/g;
let m;
while ((m = re.exec(html)) !== null) {
  scriptSrcs.push(m[1]);
}
const firstLoad = [{ name: 'index.html', bytes: fs.statSync(path.join(ROOT, 'index.html')).size }];
for (const src of scriptSrcs) {
  const full = path.join(ROOT, src);
  if (!fs.existsSync(full)) {
    fail('missing file loaded by index.html: ' + src);
    continue;
  }
  firstLoad.push({ name: src, bytes: fs.statSync(full).size });
}
let total = 0;
for (const f of firstLoad) {
  total += f.bytes;
  console.log('size  ' + f.name + '  ' + kb(f.bytes));
}
console.log('size  TOTAL first load  ' + kb(total) + '  (limit ' + kb(LIMIT_BYTES) + ')');
if (total < LIMIT_BYTES) {
  ok('first load under 300 KB');
} else {
  fail('first load is over 300 KB');
}

/* 3. No external requests */
const toScan = [{ name: 'index.html', text: html }];
for (const src of scriptSrcs) {
  toScan.push({ name: src, text: fs.readFileSync(path.join(ROOT, src), 'utf8') });
}
for (const item of toScan) {
  if (/https?:\/\//i.test(item.text) || /@import/i.test(item.text)) {
    fail('external reference found in ' + item.name);
  } else {
    ok('no external reference in ' + item.name);
  }
}
if (/<link[^>]+rel=["']?stylesheet/i.test(html) || /<link[^>]+fonts\./i.test(html)) {
  fail('external stylesheet or font link in index.html');
} else {
  ok('no external stylesheet or font link');
}

/* 4. Required pages and files exist */
const required = ['index.html', 'terms.html', 'privacy.html', 'README.md', 'CHECKLIST.md',
  'js/platform.js', 'js/logic.js', 'js/game.js', 'tests/logic.test.js', 'tests/check.js'];
for (const rel of required) {
  if (fs.existsSync(path.join(ROOT, rel))) {
    ok('present ' + rel);
  } else {
    fail('missing ' + rel);
  }
}

/* Legal links on the start screen */
if (html.includes('href="terms.html"') && html.includes('href="privacy.html"')) {
  ok('start screen links to terms and privacy pages');
} else {
  fail('start screen footer is missing the terms or privacy link');
}

console.log('');
if (problems > 0) {
  console.log(problems + ' problem(s) found');
  process.exitCode = 1;
} else {
  console.log('all checks passed');
}
