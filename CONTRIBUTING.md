# Contributing

`main` is protected. Every change goes through a pull request, needs approval from the code owner, and must pass the tests on Linux and Windows.

## Make a change

If you don't have write access, [fork the repository](https://github.com/deancabansag/netsuite-sdf-import/fork) and clone your fork instead.

```
git clone https://github.com/deancabansag/netsuite-sdf-import.git
cd netsuite-sdf-import
git switch -c my-change
```

There is nothing to install or build. After you make the change:

1. Run the tests. They use a fake CLI and never contact NetSuite.

   ```
   node --test tests/import-sdf.test.js
   ```

2. If the change affects the plugin, increase `version` in `.claude-plugin/plugin.json` and add the change to `CHANGELOG.md`.
3. Commit, push your branch and open a pull request to `main`.

   ```
   git add -A
   git commit -m "Describe the change"
   git push -u origin my-change
   ```

To try your copy in Claude Code before you push, start it from the repository folder:

```
claude --plugin-dir .
```

## Rules

- **The plugin only downloads.** Don't add anything that deploys to NetSuite or changes an account.
- **Never commit account details.** That includes credentials, auth IDs, account numbers, company names, import logs and downloaded objects or scripts.
- **Keep the script's path, options, exit codes and the `Log: ` and `No result for ` output lines.** Scheduled jobs depend on them. If one has to change, say so in the pull request.
