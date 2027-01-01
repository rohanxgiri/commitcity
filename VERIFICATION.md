# Verification record: 1.0.0

Live integration: pending

The results below are for 1.0.0-rc.1, checked on 2026-12-31 and 2027-01-01. Version 1.0.0 has since changed.

## Passed

- **Tests:** 57 tests and the type check pass on Windows 11 (Node 25.9.0) and Ubuntu on WSL2 (Node 24.24.0).
- **Same output everywhere:** all six example images are byte-for-byte identical on Windows and Linux.
- **Data accuracy:** pixel tests confirm that every building's highest point matches its value, in all three themes and both scales.
- **Separate caller:** the files in `test/caller` were placed in their own Git repository with a local remote, and the action's steps were run on Linux. The first run committed four images, the second committed nothing, a run without a token changed nothing, and a dedicated image branch worked.
- **Theme selection:** Chrome chose the right image for all 12 combinations of GitHub theme, system theme and reduced motion. The test reproduced the source rewriting done by GitHub's own page script.
- **Playback:** in Chrome the GIF plays once and stops.
- **README markup:** GitHub's Markdown API keeps every source unchanged. GitHub rewrites relative `srcset` paths in repository READMEs.
- **Dependencies:** `npm audit` reports no known vulnerabilities. npm verified the registry signatures.

## Live results

Run on GitHub with only the built-in `GITHUB_TOKEN`.

- **[CI](https://github.com/rohanxgiri/commitcity/actions/runs/53013502708):** 57 of 57 tests pass on Linux, Windows and macOS. The action smoke test and workflow lint pass.
- **[Token visibility](https://github.com/rohanxgiri/commitcity/actions/runs/53013550695):** all eight checks pass. The token had read access to its own repository's contents, yet returned 13 public commits across 4 repositories, including both named in advance.
- **Installation from a separate repository:** the reusable workflow [committed four images](https://github.com/rohanxgiri/commitcity-caller-test/actions/runs/53013552344), then [committed nothing when repeated](https://github.com/rohanxgiri/commitcity-caller-test/actions/runs/53013904054).
- **[Real data](https://github.com/rohanxgiri/commitcity-caller-test/actions/runs/53014024956):** the image shows 1, 10 and 2 commits on December 13, 30 and 31. That matches the Git history of all four repositories. Two bot commits were correctly left out.
- **[Daily schedule](https://github.com/rohanxgiri/commitcity-caller-test/actions/runs/53061612504):** run 53061612504 was started by GitHub's schedule at 00:22 UTC on 2027-01-01, with no manual trigger. It used the pinned 1.0.0-rc.1 commit and committed an updated image. The image shows 1, 10, 4 and 4 commits on December 13, 30, 31 and January 1, the same as GitHub's public commit search. It started 5 hours and 9 minutes after the scheduled 19:13 UTC; GitHub does not guarantee start times.
- **[A real profile](https://github.com/rohanxgiri/rohanxgiri/actions/runs/53021156211):** the workflow committed four images to an existing profile repository and left everything else there unchanged. In Chrome, the right image appears in dark and light mode, with and without reduced motion.
- **[Release workflow](https://github.com/rohanxgiri/commitcity/actions/runs/53017659949):** it checked and published 1.0.0-rc.1 as a pre-release.
- **GitHub page:** in Chrome, all images load, the animation plays once in both themes, and the right image appears for every combination of theme and reduced motion. Fixed GitHub themes were tested by setting the page attribute GitHub uses for signed-in visitors.

## Not yet verified

- Other browsers, phones, and a signed-in account with a fixed theme.
- An account with commits in over 100 repositories, or in organizations with access restrictions.
- Private repositories, and which fine-grained token permissions they need.
- `publish-branch` and `replace-history` on GitHub. They pass against local Git remotes.
- Creating the moving `v1` tag, which first happens with 1.0.0.

## Notes

`actionlint` 1.7.12 does not recognise `job.workflow_repository` and `job.workflow_sha`. [GitHub documents both](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#job-context), with an example that checks out a reusable workflow's own source as `generate.yml` does. They are not available on GitHub Enterprise Server. `.github/actionlint.yaml` ignores only these two messages.
