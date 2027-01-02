# Changelog

## 1.3.0 (2027-01-02)

- Lists each item the account refused for a reason that needs a look. Locked objects and bundle files are only counted.
- Lists local objects that the account did not list. Nothing is removed.
- Warns when `--types` or `--exclude` names a type that the account does not list. Type names now match in upper or lower case.
- New option `--keep-backups N` deletes this project's older backups and their logs after a run without failures. It is off by default.

Existing options and exit codes did not change, so scheduled jobs need no update.

## 1.2.1 (2026-12-29)

First public version.

- Exits 1 and names what failed when a CLI call fails. Before, most failures still exited 0.
- Imports script files in batches that fit the Windows command length limit.
