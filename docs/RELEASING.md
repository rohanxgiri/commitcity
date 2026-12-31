# Releasing

Releases follow [semantic versioning](https://semver.org). Users reference `@v1`, so inputs, outputs, file names and defaults must stay compatible within a major version.

## Before v1.0.0

1. Create the public repository as `rohanxgiri/commitcity` and push `main`. If the name differs, update it in the README, `docs/`, `examples/workflows/` and `test/caller/`.
2. Confirm CI passes on Linux, Windows and macOS.
3. Turn on **private vulnerability reporting** in the repository's security settings, since `SECURITY.md` points to it.
4. Protect `main` and tags matching `v*`. Anyone who can move `v1` can run code in every user's workflow.
5. Complete the [live test](LIVE_TEST.md) and record it. The release workflow refuses a stable tag until then.

## Publish a version

1. Update `version` in `package.json`, run `npm install --package-lock-only`, and add a dated entry to `CHANGELOG.md`.
2. Run `npm run check`, then merge to `main`.
3. Tag and push:

   ```sh
   git tag v1.0.0
   git push origin v1.0.0
   ```

The release workflow checks the tag, changelog, live-test record and tests, creates the GitHub release, and moves `v1`. Tags with a suffix, such as `v1.0.0-rc.1`, become pre-releases and do not move `v1`.

**GitHub Marketplace** is optional and manual: edit the release and select **Publish this Action to the GitHub Marketplace**. The action name must be unique there, and GitHub asks you to accept its terms.
