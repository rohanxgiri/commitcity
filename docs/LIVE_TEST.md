# Live test

This checks what local tests cannot. It uses only the built-in `GITHUB_TOKEN`. Do not create a personal token for it.

You need `rohanxgiri/commitcity` to be public, with `main` pushed and CI passing.

## 1. Can the built-in token see several repositories?

First list two or more **other** public repositories that contain commits from you in the last 30 days, on their default branch and not in forks.

1. In `commitcity`, open **Actions → Live test → Run workflow**.
2. Enter those repositories in `expected-repos`, separated by commas, and run it.
3. Read the table on the run's summary page.

| Result | Meaning |
| --- | --- |
| PASS | The check succeeded |
| REVIEW | Read the detail and explain it before continuing |
| FAIL | Stop. The built-in token is not enough, or the wrong repositories were named |

Naming repositories yourself matters. GitHub leaves out anything a token cannot see without saying so.

## 2. Does installation work from another repository?

1. Create a separate public repository, such as `commitcity-caller-test`.
2. Copy the contents of [`test/caller`](../test/caller) into it, including `.github`, and push.
3. Run **Actions → CommitCity** with **Use synthetic data** on. It should commit exactly four images to `assets/`.
4. Run it again the same day. It should report `nothing to commit`.
5. Run it with synthetic data off. Compare several days with your commits on GitHub. The graph on your profile also counts issues, pull requests and reviews, so its totals can be higher.

## 3. Does the README look right?

On the test repository's page, check each row. GitHub's theme setting is under **Settings → Appearance**.

| GitHub theme | System theme | Reduced motion | Expected image |
| --- | --- | --- | --- |
| Sync with system | Dark | Off | Graphite, animated |
| Sync with system | Light | Off | Paper, animated |
| Dark | Light | Off | Graphite, animated |
| Light | Dark | Off | Paper, animated |
| Sync with system | Dark | On | Graphite, still |
| Sync with system | Light | On | Paper, still |

Also check that:

- the animation plays once and stops on the finished city;
- both still images appear below it;
- the page looks right on a phone.

## 4. Record the result

In `VERIFICATION.md`, add the date and links to the runs, then replace the line `Live integration: not run` with `Live integration: passed`. The release workflow looks for that exact line before it accepts a stable version.

Delete the test repository when you are done.
