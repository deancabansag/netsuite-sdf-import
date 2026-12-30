# NetSuite SDF Import

A Claude plugin that downloads custom objects and SuiteScript files from a NetSuite account into a SuiteCloud (SDF) account customization project. It never deploys.

This is an independent tool. It is not made or supported by Oracle or NetSuite. Try it on a sandbox first.

## Before you start

- Node.js and the SuiteCloud CLI (`@oracle/suitecloud-cli`, tested with 4.1.1), installed globally.
- An SDF account customization project (not a SuiteApp), signed in, with its auth ID as `defaultAuthId` in `project.json`.

## Install

Use one of these, not both. Two plugins with the same name can conflict.

### On your claude.ai account (cloud, Cowork and terminal sessions)

1. Open [Customize > Plugins](https://claude.ai/customize/plugins) and choose **Add > Add marketplace**.
2. Enter `deancabansag/netsuite-sdf-import`, then install **NetSuite SDF Import** from it.
3. Turn on **Sync automatically** for the marketplace. Otherwise, select **Check for updates** to get new versions.
4. If you uploaded an earlier copy of this plugin, remove it.
5. Start a new session and check the plugin's version.

Terminal sessions load it when you are signed in to Claude Code 2.1.273 or later with the same claude.ai account, not with an API key.

### On one computer only

In Claude Code, run:

```
/plugin marketplace add deancabansag/netsuite-sdf-import
/plugin install netsuite-sdf-import@netsuite-sdf-import
```

This copy does not load in cloud sessions.

### Use it

Ask Claude to import or refresh your SDF project.

## Run without Claude

Clone the repository, then run the script. There is nothing to build.

```
git clone https://github.com/deancabansag/netsuite-sdf-import.git
cd netsuite-sdf-import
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

To update a clone, run `git pull` in it. Plugin updates do not change a clone, so do this for any scheduled job that runs the script from one.

## Test

```
node --test tests/import-sdf.test.js
```

The tests use a fake CLI and never contact NetSuite.

## Contribute

See [CONTRIBUTING.md](CONTRIBUTING.md). Report problems in [Issues](https://github.com/deancabansag/netsuite-sdf-import/issues), without account details or credentials.

## License

MIT. See [LICENSE](LICENSE).
