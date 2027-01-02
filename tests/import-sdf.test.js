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
  if (cfg.groupedOnce && ids.length > 1) {
    console.log('The following objects have not been imported:\\n    - customrecord:' + ids.join(' ') + ' failed: Something in this batch is wrong..');
    process.exit(0);
  }
  const locked = ids.filter((id) => id === cfg.lockedId);
  if (locked.length < ids.length) console.log('The following objects have been imported:');
  if (locked.length) console.log('The following objects have not been imported:\\n  - customrecord:' + locked[0] + ' failed: Object is locked');
  if (cfg.refused) console.log('The following objects have not been imported:\\n' + cfg.refused.map((line) => '    - ' + line).join('\\n'));
}
if (args[0] === 'file:list') console.log(cfg.files.join('\\n'));
if (args[0] === 'file:import') {
  if (args.includes(cfg.badFile)) fail();
  console.log('The following files were imported:');
  if (cfg.refusedFile) console.log('The following files were not imported:\\n' + cfg.refusedFile);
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
  for (const file of cfg.local || []) {
    const full = path.join(project, 'src', 'Objects', file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, '<x/>');
  }
  const backups = path.join(dir, '_backups');
  for (const name of cfg.backups || []) {
    fs.mkdirSync(path.join(backups, name), { recursive: true });
    fs.writeFileSync(path.join(backups, `${name}-import.log`), '');
  }
  const calls = path.join(dir, 'calls.jsonl');
  const env = { ...process.env };
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
  env[pathKey] = bin + path.delimiter + env[pathKey];
  env.FAKE_CLI = path.join(dir, 'fake-cli.json');
  fs.writeFileSync(env.FAKE_CLI, JSON.stringify({ calls, objects: ['customrecord:customrecord_a', 'customrecord:customrecord_b'], files: ['/SuiteScripts/a.js'], ...cfg }));
  const r = spawnSync(process.execPath, [SCRIPT, '--project', project, '--auth', 'TEST', ...extraArgs], { env, encoding: 'utf8' });
  const made = fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
  return { status: r.status, output: r.stdout + r.stderr, calls: made, backups: fs.existsSync(backups) ? fs.readdirSync(backups) : [] };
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

const LOCKED = 'You cannot download the XML file for this object because it is locked..';

test('expected refusals are counted, others are named, and the run still exits 0', (t) => {
  const r = runImport(t, {
    refused: [
      `customlist:customlist_locked failed: ${LOCKED}`,
      '/SuiteBundles/Bundle 1/My Folder/x.js failed: The file path is invalid or not supported..',
      "workflow:customworkflow_x failed: The feature 'Some Feature' required to access this page is not enabled in this account..",
    ],
  });
  assert.strictEqual(r.status, 0, r.output);
  assert.match(r.output, /^Refused as expected: 1 locked objects, 1 bundle files$/m);
  assert.match(r.output, /^Refused for another reason: 1$/m);
  assert.match(r.output, /workflow:customworkflow_x: The feature 'Some Feature'/);
  assert.doesNotMatch(r.output, /customlist_locked/);
});

test('a refused script file is named', (t) => {
  const r = runImport(t, { refusedFile: '/SuiteScripts/My Folder/a.js, You have no access.' });
  assert.strictEqual(r.status, 0, r.output);
  assert.match(r.output, /^Refused for another reason: 1$/m);
  assert.match(r.output, /\/SuiteScripts\/My Folder\/a\.js, You have no access\./);
});

test('a batch that fails and then succeeds on retry is not reported as refused', (t) => {
  const r = runImport(t, { groupedOnce: true });
  assert.strictEqual(r.status, 0, r.output);
  assert.doesNotMatch(r.output, /Refused for another reason/);
});

test('local objects the account does not list are named and kept', (t) => {
  const r = runImport(t, {
    objects: ['customrecord:customrecord_a', 'savedsearch:customsearch_b', 'customsegment:cseg_c'],
    local: ['customrecord_a.xml', 'customsearch_b.xml', 'customrecord_cseg_c.xml', 'custtmpl_d.template.xml', 'sub/customrecord_gone.xml'],
  });
  assert.strictEqual(r.status, 0, r.output);
  assert.match(r.output, /^Local objects the account did not list \(kept\): 1$/m);
  assert.match(r.output, /customrecord_gone/);
  assert.doesNotMatch(r.output, /customsearch_b|cseg_c|custtmpl_d/);
});

test('a type the account does not list gets a warning', (t) => {
  const r = runImport(t, {}, ['--exclude', 'savedserch']);
  assert.strictEqual(r.status, 0, r.output);
  assert.match(r.output, /^Warning: the account lists no savedserch objects\. Check the spelling\.$/m);
  assert.doesNotMatch(runImport(t).output, /Warning/);
});

test('type names match in any letter case', (t) => {
  const objects = ['addressForm:custform_a', 'savedsearch:customsearch_b'];
  const r = runImport(t, { objects }, ['--types', 'addressform,savedsearch', '--exclude', 'SavedSearch']);
  assert.strictEqual(r.status, 0, r.output);
  assert.deepStrictEqual(r.calls.filter((c) => c[0] === 'object:import').map((c) => c[2]), ['addressForm']);
  assert.doesNotMatch(r.output, /Warning/);
});

const OLD = ['project-20200101T0000', 'project-20200102T0000', 'project-20200103T0000'];
const OTHERS = ['project-two-20200101T0000', 'reports-20200101T0000', 'project-notes', 'project-20200101T0000-copy'];

test('backups are never removed by default', (t) => {
  const r = runImport(t, { backups: OLD });
  for (const name of OLD) assert.ok(r.backups.includes(name));
});

test('--keep-backups removes only the oldest backups of this project and their logs', (t) => {
  const r = runImport(t, { backups: [...OLD, ...OTHERS] }, ['--keep-backups', '2']);
  assert.strictEqual(r.status, 0, r.output);
  for (const name of OLD.slice(0, 2)) assert.ok(!r.backups.some((b) => b === name || b === `${name}-import.log`), name);
  for (const name of [OLD[2], ...OTHERS]) assert.ok(r.backups.includes(name) && r.backups.includes(`${name}-import.log`), name);
});

test('--keep-backups removes nothing after a failed run', (t) => {
  const r = runImport(t, { backups: OLD, badId: 'customrecord_a' }, ['--keep-backups', '1']);
  assert.strictEqual(r.status, 1, r.output);
  for (const name of OLD) assert.ok(r.backups.includes(name));
});

test('a bad --keep-backups value stops before anything runs', (t) => {
  for (const extra of [['--keep-backups', '0'], ['--keep-backups', 'two'], ['--keep-backups']]) {
    const r = runImport(t, {}, extra);
    assert.strictEqual(r.status, 1, r.output);
    assert.deepStrictEqual([r.calls, r.backups], [[], []]);
  }
});

test('the output has one line that starts with "Log: "', (t) => {
  const r = runImport(t, { local: ['customrecord_gone.xml'], backups: OLD }, ['--keep-backups', '1']);
  assert.strictEqual(r.output.match(/^Log: /gm).length, 1);
});
