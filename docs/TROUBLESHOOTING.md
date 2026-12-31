# Troubleshooting

Open the failed run in the **Actions** tab. The error message is at the top. A failed run never replaces your current images.

| Message or symptom | What to do |
| --- | --- |
| `Could not push the generated files` | Keep `permissions: contents: write` in the workflow. If a branch rule blocks direct pushes, allow GitHub Actions to bypass it. |
| `GitHub rejected the token (HTTP 401)` | Your personal token expired or was revoked. Create a new one and update the secret. |
| `GitHub user not found` | Set `username`. This happens when the repository belongs to an organization. |
| `Commit coverage mismatch` | GitHub could not itemise every commit for this token. Run it again later. If it continues, open an issue without including private details. |
| `zero commits for every day that had some` | Your token probably lost access, so check it first. If you really removed that activity, for example by making a repository private, delete the old images and run again. |
| `did not create, so its history was not replaced` | `publish-branch` names a branch with other files. Choose an unused name. |
| `GitHub rate limit reached` | Wait an hour and run it again. |
| `Unsafe output directory` | Use a plain folder name such as `assets`. |
| `Cannot publish from a detached checkout` | Run the workflow on a branch, not a tag or pull request. |
| Workflow or action is not allowed | In **Settings → Actions → General**, allow actions and reusable workflows from `rohanxgiri/commitcity`. |

## The city stopped updating

GitHub disables scheduled workflows in public repositories after 60 days without repository activity. To restart it:

1. Open **Actions → CommitCity** and select **Enable workflow**.
2. Select **Run workflow** to refresh the images now.

With the GitHub CLI: `gh workflow enable commitcity.yml && gh workflow run commitcity.yml`.

No data is lost. The next run redraws the whole window. A single late or missing run is normal, because GitHub can delay or drop scheduled runs.

## The image looks old

Browsers and GitHub cache images for a few minutes. Reload without the cache. Today's count also stays as it was at the last run until the next one.

## A count looks wrong

Compare it with the [counting rules](AUTHENTICATION.md#which-commits-are-counted). The usual causes are an unlinked commit email, work on another branch, or work in a fork.

## The animation does not play

It plays once per page load; reload the page to see it again. If your system or GitHub settings reduce motion, you see the still image, or the GIF paused on its first frame.

## PowerShell reports `Unexpected argument`

PowerShell removes the bare `--` from `npm start -- --demo`. Run `node src/cli.ts --demo` instead, or quote the separator: `npm start '--' --demo`.
