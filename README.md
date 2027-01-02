# NetSuite SDF Import

A Claude plugin that downloads custom objects and SuiteScript files from a NetSuite account into a SuiteCloud (SDF) account customization project. It never deploys.

This is an independent tool. It is not made or supported by Oracle or NetSuite. Try it on a sandbox first.

## Why use this

If you need a few objects, you don't need this. Use the SuiteCloud CLI:

```
suitecloud object:import --type customrecordtype --scriptid customrecord_example --destinationfolder /Objects
```

This plugin is for refreshing a whole account: for example, to bring a project back in line with production after changes were made in the NetSuite UI, or to keep a Git copy of an account up to date on a schedule. It runs the same CLI commands and handles the parts you would otherwise script yourself.

| Refreshing a whole account | SuiteCloud CLI | This plugin |
|---|---|---|
| Leave out saved searches, workbooks and datasets | `--type ALL` has no exclude option, so you import type by type | Skipped by default, and you can change the list |
| One object makes an import call fail | You work out which object it was and run the rest again | Splits the batch, retries and names the object that failed |
| Import everything in `/SuiteScripts` | You run `file:list`, then pass each path to `file:import` | Does both, in batches that fit the Windows command length limit |
| Undo an import that overwrote local work | Your own Git history or backup | Copies the project before it starts |
| Avoid importing from the wrong account | Uses the project's default auth ID without asking | Stops unless the auth ID you give matches the project's |
| Find the refusals that matter | You read through the output, where locked bundle objects can hide the rest | Counts the normal ones and lists the others with their reasons |
| Find local objects that were deleted in NetSuite | You compare your project with `object:list` yourself | Lists them for you to check |
| Run it as a scheduled job | You check the result of each command | One command, one log, and exit code 1 if a call fails |

When you ask Claude to run it, Claude also confirms the account and scope with you first, and knows which errors are normal, such as locked objects from a bundle.

### What it doesn't do

- It doesn't deploy, validate or change anything in NetSuite.
- It isn't faster. It runs one CLI command at a time, so a large account can take a long time.
- It doesn't import only what changed. Use `git diff` afterwards to see the changes.
- It doesn't delete local objects that no longer exist in the account. It lists them for you to check.
- It can't import anything that the CLI can't, such as locked bundle objects.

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
| `--types a,b` | Import only these object types. Upper or lower case doesn't matter. |
| `--exclude a,b` | Replace the default exclusions. Upper or lower case doesn't matter. |
| `--no-files` | Skip `/SuiteScripts`. |
| `--keep-backups N` | After a run without failures, delete this project's older backups and their logs, and keep the newest N. Without it, no backup is ever deleted. |

Excluded by default: `savedsearch`, `workbook`, `dataset`, `centercategory`, `centertab`, `centerlink`, `reportdefinition`.

It exits 1 and names what failed when a CLI call fails. Items the account refuses do not change the exit code.

At the end it prints:

- how many locked objects and bundle files the account refused, which is normal
- each item refused for another reason, such as a feature that is not enabled, with that reason
- local objects that the account did not list. They may have been deleted in NetSuite, or your role can't see them. Nothing is removed.

For example:

```
Refused as expected: 120 locked objects, 8 bundle files
Refused for another reason: 1
  workflow:customworkflow_example: The feature 'Example Feature' required to access this page is not enabled in this account..
Local objects the account did not list (kept): 1
  customrecord_old_example.xml
Backup: <folder>/_backups/<project>-20270102T0700
Log: <folder>/_backups/<project>-20270102T0700-import.log
```

It also warns when `--types` or `--exclude` names a type that the account does not list, which usually means a typing mistake.

To update a clone, run `git pull` in it. Plugin updates do not change a clone, so do this for any scheduled job that runs the script from one.

See [CHANGELOG.md](CHANGELOG.md) for what changed in each version.

## Test

```
node --test tests/import-sdf.test.js
```

The tests use a fake CLI and never contact NetSuite.

## Contribute

See [CONTRIBUTING.md](CONTRIBUTING.md). Report problems in [Issues](https://github.com/deancabansag/netsuite-sdf-import/issues), without account details or credentials.

## License

MIT. See [LICENSE](LICENSE).
