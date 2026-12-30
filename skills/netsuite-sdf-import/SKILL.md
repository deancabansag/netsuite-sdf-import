---
name: netsuite-sdf-import
description: Use when asked to import, refresh or download SDF custom objects or SuiteScript files from a NetSuite account into a SuiteCloud (SDF) account customization project.
---

# NetSuite SDF Import

For account customization projects only, not SuiteApps. It downloads; it never deploys.

## Before importing

1. Read the project's `CLAUDE.md`. Its rules win over this skill.
2. Check that `suitecloud` is installed and signed in. A cloud environment has neither unless it was set up; if missing, say so and stop.
3. Tell the user the auth ID (`project.json` `defaultAuthId`), the account, the scope and that local files will be overwritten, then wait for an OK. Never guess a login or borrow one from another client.

## Run

```
node <this skill's folder>/scripts/import-sdf.js --project "<project folder>" --auth <authId>
```

Run it in the background; a full import takes a long time. It copies the project to `_backups` beside it, imports, and writes a log there. `--types a,b` limits the object types and `--no-files` skips `/SuiteScripts`. It exits 1 and names what failed when a CLI call fails; objects or files the account refuses, such as locked ones, are only in the log.

## Excluded by default

`savedsearch`, `workbook`, `dataset` (change these in NetSuite), `centercategory`, `centertab`, `centerlink`, `reportdefinition` (custom reports). Replace the list with `--exclude a,b` when the user or the project's `CLAUDE.md` asks for something else.

## Errors

| Error | What to do |
|---|---|
| `"destinationfolder" option is mandatory` | CLI 4.x needs `--destinationfolder /Objects`. The script passes it. |
| Several IDs on one line, `failed: ...` | One bad ID fails the whole call. The script halves the batch and retries. |
| Object is locked | Locked bundle object. Expected. |
| Feature ... is not enabled | Leave the object out; do not change account features. |
| `/SuiteBundles/... file path is invalid` | Bundle script. Expected. |
| Sign-in breaks after parallel commands | Run CLI commands one at a time; renew the sign-in. |

## After

Report counts, unexplained failures and local objects the account no longer lists (ask before removing them). Record the run in the project's `IMPORT_LOG.md`, and new errors with their fix in its `CLAUDE.md`.
