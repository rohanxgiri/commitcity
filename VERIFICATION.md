# Verification record: 1.0.0-rc.1

Live integration: not run

Checked on 2026-12-31.

## Passed

- **Tests:** 57 tests and the type check pass on Windows 11 (Node 25.9.0) and Ubuntu on WSL2 (Node 24.24.0).
- **Same output everywhere:** all six example images are byte-for-byte identical on Windows and Linux.
- **Data accuracy:** pixel tests confirm that every building's highest point matches its value, in all three themes and both scales.
- **Separate caller:** the files in `test/caller` were placed in their own Git repository with a local remote, and the action's steps were run on Linux. The first run committed four images, the second committed nothing, a run without a token changed nothing, and a dedicated image branch worked.
- **Theme selection:** Chrome chose the right image for all 12 combinations of GitHub theme, system theme and reduced motion. The test reproduced the source rewriting done by GitHub's own page script.
- **Playback:** in Chrome the GIF plays once and stops.
- **README markup:** GitHub's Markdown API keeps every source unchanged. GitHub rewrites relative `srcset` paths in repository READMEs.
- **Dependencies:** `npm audit` reports no known vulnerabilities. npm verified the registry signatures.

## Not yet verified

- Any authenticated GitHub request. API tests use simulated responses.
- Whether the built-in `GITHUB_TOKEN` sees public commits across repositories.
- The action, reusable workflow, live test and release workflow on GitHub's runners.
- macOS. CI covers it, but has not run yet.
- The images on a real GitHub page.
- Which fine-grained token permissions are enough for private repositories.

[docs/LIVE_TEST.md](docs/LIVE_TEST.md) has the steps.

## Notes

`actionlint` 1.7.12 does not recognise `job.workflow_repository` and `job.workflow_sha`. [GitHub documents both](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#job-context), with an example that checks out a reusable workflow's own source as `generate.yml` does. They are not available on GitHub Enterprise Server. `.github/actionlint.yaml` ignores only these two messages.
