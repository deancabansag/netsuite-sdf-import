# NetSuite SDF Import

A Claude plugin that downloads custom objects and SuiteScript files from a NetSuite account into a SuiteCloud (SDF) account customization project. It never deploys.

This is an independent tool. It is not made or supported by Oracle or NetSuite. Try it on a sandbox first.

## Before you start

- Node.js and the SuiteCloud CLI (`@oracle/suitecloud-cli`, tested with 4.1.1), installed globally.
- An SDF account customization project (not a SuiteApp), signed in, with its auth ID as `defaultAuthId` in `project.json`.

## Install in Claude Code

```
/plugin marketplace add deancabansag/netsuite-sdf-import
/plugin install netsuite-sdf-import@netsuite-sdf-import
```

Then ask Claude to import or refresh your SDF project.

## Run without Claude

```
node skills/netsuite-sdf-import/scripts/import-sdf.js --project "<project folder>" --auth <authId>
```

**The import overwrites local files.** It first copies the project (without `.git` and `node_modules`) to a `_backups` folder beside it, and writes a log there.

| Option | Effect |
|---|---|
| `--project <folder>` | SDF project folder. Default: the current folder. |
| `--auth <authId>` | Required. Must match `defaultAuthId` in `project.json`. |
| `--types a,b` | Import only these object types. |
| `--exclude a,b` | Replace the default exclusions. |
| `--no-files` | Skip `/SuiteScripts`. |

Excluded by default: `savedsearch`, `workbook`, `dataset`, `centercategory`, `centertab`, `centerlink`, `reportdefinition`.

It exits 1 and names what failed when a CLI call fails. Items the account refuses, such as locked objects, are only in the log.

## Test

```
node --test tests/import-sdf.test.js
```

The tests use a fake CLI and never contact NetSuite.

## License

MIT. See [LICENSE](LICENSE).
