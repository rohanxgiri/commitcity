# Releasing

Releases follow [semantic versioning](https://semver.org). Users reference `@v1`, so inputs, outputs, file names and defaults must stay compatible within a major version.

## Before v1.0.0

1. Create the public repository as `rohanxgiri/commitcity` and push `main`. If the name differs, update it in the README, `docs/`, `examples/workflows/` and `test/caller/`.
2. Confirm CI passes on Linux, Windows and macOS.
3. Turn on **private vulnerability reporting** in the repository's security settings, since `SECURITY.md` points to it.
4. Add the [repository rulesets](#repository-rulesets).
5. Complete the [live test](LIVE_TEST.md) and record it. The release workflow refuses a stable tag until then.

## Publish a version

1. Update `version` in `package.json`, run `npm install --package-lock-only`, and add a dated entry to `CHANGELOG.md`.
2. Run `npm run check`, then merge to `main` through a pull request.
3. Tag the merged commit and push the tag:

   ```sh
   git switch main
   git pull --ff-only
   git tag v1.0.0
   git push origin v1.0.0
   ```

The release workflow checks the tag, changelog, live-test record and tests, creates the GitHub release, and moves `v1`. Tags with a suffix, such as `v1.0.0-rc.1`, become pre-releases and do not move `v1`.

A published version is permanent. If a release turns out to be wrong, publish the next patch version instead of moving its tag.

**GitHub Marketplace** is optional and manual: edit the release and select **Publish this Action to the GitHub Marketplace**. The action name must be unique there, and GitHub asks you to accept its terms.

## Repository rulesets

Create both under **Settings → Rules → Rulesets**, with enforcement **Active** and an empty bypass list.

| Ruleset | Target | Rules |
| --- | --- | --- |
| Branch: `Protect main` | Default branch | Restrict deletions, block force pushes, require a pull request (0 approvals), require the five `CI` checks |
| Tag: `Permanent version tags` | `v*.*.*` | Restrict updates, restrict deletions, block force pushes |

- **Do not use `v*` as the tag pattern.** It also matches `v1`, and the release workflow's built-in token cannot bypass a ruleset, so it could no longer move `v1`.
- **Do not select Restrict creations for tags.** It would block new versions.
- **Do not require the `studio` check.** It only runs when Studio files change, so other pull requests would wait for it forever.

`v1` can be moved by anyone with write access to the repository. Whoever can move it can run code in every user's workflow, so grant write access sparingly.
