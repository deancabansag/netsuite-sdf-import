// Imports custom objects and SuiteScript files into an SDF account customization project. Never deploys.
const { spawnSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const list = (name) => opt(name)?.toLowerCase().split(',').filter(Boolean);
const project = path.resolve(opt('--project') || '.');
const auth = opt('--auth');
const exclude = list('--exclude') || ['savedsearch', 'workbook', 'dataset', 'centercategory', 'centertab', 'centerlink', 'reportdefinition'];
const only = list('--types');
const keep = args.includes('--keep-backups') ? Number(opt('--keep-backups')) : undefined;
if (keep !== undefined && !(Number.isInteger(keep) && keep > 0)) throw new Error('--keep-backups needs a whole number, 1 or more.');

const configured = JSON.parse(fs.readFileSync(path.join(project, 'project.json'), 'utf8')).defaultAuthId;
if (!auth || auth !== configured) {
  throw new Error(`Pass --auth matching project.json defaultAuthId (${configured}).`);
}

// On Windows run the CLI's JavaScript with node, so account-supplied names never pass through a shell.
const cli = process.platform === 'win32'
  ? [process.execPath, path.join(execSync('npm root -g').toString().trim(), '@oracle', 'suitecloud-cli', 'src', 'suitecloud.js')]
  : ['suitecloud'];

const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13);
const backups = path.join(path.dirname(project), '_backups');
const backup = path.join(backups, `${path.basename(project)}-${stamp}`);
const log = `${backup}-import.log`;
fs.mkdirSync(backups, { recursive: true });
fs.cpSync(project, backup, { recursive: true, filter: (f) => !['node_modules', '.git'].includes(path.basename(f)) });

// The CLI exits non-zero only when a whole call fails; items it refuses, such as locked objects, are in the log.
const failures = [];
function fail(message) {
  failures.push(message);
  console.error(message);
}

function run(cliArgs) {
  const r = spawnSync(cli[0], [...cli.slice(1), ...cliArgs], { cwd: project, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) throw r.error;
  const out = `${r.stdout}${r.stderr}`.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
  fs.appendFileSync(log, `=== ${cliArgs.join(' ')}\n${out}\n`);
  if (/invalid_grant|INVALID_LOGIN|authentication .{0,20}(invalid|expired)/.test(out)) throw new Error(`Sign-in failed:\n${out}`);
  return { out, ok: r.status === 0 };
}

// Items the account refuses do not fail the run. Locked bundle objects and bundle files are normal; the rest need a look.
const locked = new Set();
const bundleFiles = new Set();
const refused = new Set();
function noteRefusals(out) {
  for (const [, item, reason] of out.matchAll(/^\s*- (.+?) failed: (.+?)\s*$/gm)) {
    if (/is locked/.test(reason)) locked.add(item);
    else if (item.startsWith('/SuiteBundles/')) bundleFiles.add(item);
    else refused.add(`${item}: ${reason}`);
  }
}

// One bad ID fails a whole call, so halve the batch when several IDs fail together or nothing is reported.
function importBatch(type, ids) {
  const { out } = run(['object:import', '--type', type, '--scriptid', ...ids, '--destinationfolder', '/Objects']);
  const grouped = new RegExp(`^\\s*- ${type}:\\S+( \\S+)+ failed:`, 'mi').test(out);
  const noResult = !/have (not )?been imported/.test(out);
  if ((grouped || noResult) && ids.length > 1) {
    const half = Math.floor(ids.length / 2);
    importBatch(type, ids.slice(0, half));
    importBatch(type, ids.slice(half));
  } else {
    noteRefusals(out);
    if (noResult) fail(`No result for ${type}:${ids[0]}`);
  }
}

const { out: listed, ok: listOk } = run(['object:list']);
if (!listOk) throw new Error(`Listing objects failed. See ${log}`);
const byType = {};
const objects = [...listed.matchAll(/^([A-Za-z]+):(\S+)\s*$/gm)];
const accountTypes = new Set(objects.map(([, type]) => type.toLowerCase()));
for (const type of [...(list('--exclude') || []), ...(only || [])]) {
  if (!accountTypes.has(type)) console.warn(`Warning: the account lists no ${type} objects. Check the spelling.`);
}
for (const [, type, id] of objects) {
  if (exclude.includes(type.toLowerCase()) || (only && !only.includes(type.toLowerCase()))) continue;
  (byType[type] ||= []).push(id);
}
if (!Object.keys(byType).length) throw new Error(`No objects to import. See ${log}`);

for (const type of Object.keys(byType).sort()) {
  const ids = byType[type];
  for (let i = 0; i < ids.length; i += 25) importBatch(type, ids.slice(i, i + 25));
  console.log(`${type}: ${ids.length} requested`);
}

if (!args.includes('--no-files')) {
  const { out, ok } = run(['file:list', '--folder', '/SuiteScripts']);
  if (!ok) fail('Listing /SuiteScripts failed');
  const files = [...out.matchAll(/(\/SuiteScripts\/.*?)\s*$/gm)].map((m) => m[1]);
  // Windows allows 32,767 characters per command, so split the paths. The 3 covers quotes and a space.
  const batches = [];
  let size = Infinity;
  for (const file of files) {
    if (size + file.length + 3 > 25000) {
      batches.push([]);
      size = 0;
    }
    batches.at(-1).push(file);
    size += file.length + 3;
  }
  for (const batch of batches) {
    const imported = run(['file:import', '--paths', ...batch]);
    const notImported = imported.out.split('The following files were not imported:')[1] || '';
    for (const [line] of notImported.matchAll(/\/SuiteScripts\/.*\S/g)) refused.add(line);
    if (!imported.ok) fail(`Import failed for ${batch.length} script files, ${batch[0]} to ${batch.at(-1)}`);
  }
  console.log(`script files: ${files.length}`);
}

if (locked.size || bundleFiles.size) console.log(`Refused as expected: ${locked.size} locked objects, ${bundleFiles.size} bundle files`);
if (refused.size) console.log(`Refused for another reason: ${refused.size}\n  ${[...refused].join('\n  ')}`);

const objectsFolder = ['src/Objects', 'Objects'].map((f) => path.join(project, f)).find((f) => fs.existsSync(f));
if (objectsFolder) {
  const ids = new Set(objects.map(([, , id]) => id));
  // A custom segment brings its own record type, which the account does not list.
  for (const [, type, id] of objects) if (type === 'customsegment') ids.add(`customrecord_${id}`);
  const extra = fs.readdirSync(objectsFolder, { recursive: true })
    .filter((f) => f.endsWith('.xml') && !f.endsWith('.template.xml') && !ids.has(path.basename(f, '.xml')));
  if (extra.length) console.log(`Local objects the account did not list (kept): ${extra.length}\n  ${extra.join('\n  ')}`);
}

if (keep && !failures.length) {
  // Match this project's exact backup name, because other folders here may be the only copy of something.
  const prefix = `${path.basename(project)}-`;
  const old = fs.readdirSync(backups, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith(prefix) && /^\d{8}T\d{4}$/.test(d.name.slice(prefix.length)))
    .map((d) => d.name).sort().slice(0, -keep);
  for (const name of old) {
    try {
      fs.rmSync(path.join(backups, name), { recursive: true });
      fs.rmSync(path.join(backups, `${name}-import.log`), { force: true });
      console.log(`Removed old backup: ${name}`);
    } catch (e) {
      console.warn(`Could not remove old backup ${name}: ${e.message}`);
    }
  }
}
console.log(`Backup: ${backup}\nLog: ${log}`);
if (failures.length) {
  console.error(`${failures.length} failed. See the log.`);
  process.exitCode = 1;
}
