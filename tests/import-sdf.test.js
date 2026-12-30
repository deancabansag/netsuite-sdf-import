// Runs the real script against a fake SuiteCloud CLI. No NetSuite account is contacted.
// Run: node --test tests/import-sdf.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRIPT = path.join(__dirname, '..', 'skills', 'netsuite-sdf-import', 'scripts', 'import-sdf.js');

// The fake logs each call, prints canned output and exits like CLI 4.1.1: 1 when a whole call fails, 0 when single items are refused.
const FAKE_CLI = `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(process.env.FAKE_CLI, 'utf8'));
fs.appendFileSync(cfg.calls, JSON.stringify(args) + '\\n');
const fail = () => { console.error('Something went wrong'); process.exit(1); };
if (args[0] === cfg.fail) fail();
if (args[0] === 'object:list') console.log(cfg.objects.join('\\n'));
if (args[0] === 'object:import') {
  const ids = args.slice(args.indexOf('--scriptid') + 1, args.indexOf('--destinationfolder'));
  if (ids.includes(cfg.badId)) fail();
  const locked = ids.filter((id) => id === cfg.lockedId);
  if (locked.length < ids.length) console.log('The following objects have been imported:');
  if (locked.length) console.log('The following objects have not been imported:\\n  - customrecord:' + locked[0] + ' failed: Object is locked');
}
if (args[0] === 'file:list') console.log(cfg.files.join('\\n'));
if (args[0] === 'file:import') {
  if (args.includes(cfg.badFile)) fail();
  console.log('The following files were imported:');
}
`;

function runImport(t, cfg = {}, extraArgs = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'import-sdf-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = path.join(dir, 'project');
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(project);
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(project, 'project.json'), '{"defaultAuthId":"TEST"}');
  if (process.platform === 'win32') {
    const src = path.join(bin, '@oracle', 'suitecloud-cli', 'src');
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'suitecloud.js'), FAKE_CLI);
    fs.writeFileSync(path.join(bin, 'npm.cmd'), `@echo ${bin}\r\n`);
  } else {
    fs.writeFileSync(path.join(bin, 'suitecloud'), FAKE_CLI, { mode: 0o755 });
  }
  const calls = path.join(dir, 'calls.jsonl');
  const env = { ...process.env };
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
  env[pathKey] = bin + path.delimiter + env[pathKey];
  env.FAKE_CLI = path.join(dir, 'fake-cli.json');
  fs.writeFileSync(env.FAKE_CLI, JSON.stringify({ calls, objects: ['customrecord:customrecord_a', 'customrecord:customrecord_b'], files: ['/SuiteScripts/a.js'], ...cfg }));
  const r = spawnSync(process.execPath, [SCRIPT, '--project', project, '--auth', 'TEST', ...extraArgs], { env, encoding: 'utf8' });
  const made = fs.readFileSync(calls, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  return { status: r.status, output: r.stdout + r.stderr, calls: made };
}

test('a clean import exits 0', (t) => {
  const r = runImport(t);
  assert.strictEqual(r.status, 0, r.output);
});

test('a refused object, such as a locked one, still exits 0', (t) => {
  const r = runImport(t, { lockedId: 'customrecord_b' });
  assert.strictEqual(r.status, 0, r.output);
});

test('a failed object list exits 1 and imports nothing', (t) => {
  const r = runImport(t, { fail: 'object:list' });
  assert.strictEqual(r.status, 1, r.output);
  assert.deepStrictEqual(r.calls.map((c) => c[0]), ['object:list']);
});

test('an object that fails on its own exits 1, is named, and the rest still imports', (t) => {
  const r = runImport(t, { badId: 'customrecord_a' });
  assert.strictEqual(r.status, 1, r.output);
  // Scheduled wrappers read these two lines.
  assert.match(r.output, /^No result for customrecord:customrecord_a$/m);
  assert.match(r.output, /^Log: /m);
  assert.ok(r.calls.some((c) => c[0] === 'object:import' && c.includes('customrecord_b') && !c.includes('customrecord_a')));
  assert.ok(r.calls.some((c) => c[0] === 'file:import'));
});

test('a failed file list exits 1', (t) => {
  assert.strictEqual(runImport(t, { fail: 'file:list' }).status, 1);
});

test('a failed file import exits 1', (t) => {
  assert.strictEqual(runImport(t, { fail: 'file:import' }).status, 1);
});

test('many files are split into calls that fit the Windows command limit, each file once', (t) => {
  const files = Array.from({ length: 600 }, (_, i) => `/SuiteScripts/Some Folder/${'x'.repeat(60)}_${i}.js`);
  const r = runImport(t, { files });
  assert.strictEqual(r.status, 0, r.output);
  const imports = r.calls.filter((c) => c[0] === 'file:import');
  assert.deepStrictEqual(imports.flatMap((c) => c.slice(2)), files);
  for (const c of imports) assert.ok(c.join('" "').length < 30000, `call of ${c.join(' ').length} characters`);
});

test('one failed file call does not stop the next one, and exits 1', (t) => {
  const files = Array.from({ length: 600 }, (_, i) => `/SuiteScripts/${'x'.repeat(60)}_${i}.js`);
  const r = runImport(t, { files, badFile: files[0] });
  assert.strictEqual(r.status, 1, r.output);
  assert.ok(r.calls.some((c) => c[0] === 'file:import' && c.includes(files[599])));
});
