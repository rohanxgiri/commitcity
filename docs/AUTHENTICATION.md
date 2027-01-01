# Authentication and data

## Public repositories

You do not need to create a token. The workflow uses the `GITHUB_TOKEN` that GitHub issues for each job and expires afterwards.

GitHub documents that token as limited to the repository running the workflow, and does not say whether it can read all of your public contributions. In our [live test](../VERIFICATION.md#live-results) it returned public commits from every repository we expected.

The `contents: write` permission in the workflow is there to commit the images.

## Private repositories

> **Warning:** This publishes your private activity. Anyone who can see the image can read how many commits you made on each day, including at work. Check that your employer allows it.

Private repositories are excluded unless you set `include-private: true` and supply a personal token:

1. [Create a token](https://github.com/settings/personal-access-tokens/new). Prefer a fine-grained token with an expiry date, limited to the repositories you want counted, with read-only **Contents** and **Metadata** access. A classic token needs the much broader `repo` scope.
2. In your profile repository, open **Settings → Secrets and variables → Actions** and save it as `COMMITCITY_TOKEN`.
3. Use [`commitcity-private.yml`](../examples/workflows/commitcity-private.yml).

The image is labelled "public + private". If GitHub reports private contributions that the token cannot see, the run shows a warning. When the token expires, runs fail and your last images stay in place until you replace it.

Supplying a token without `include-private` still draws public repositories only.

## How the token is handled

- It is sent only to `https://api.github.com/graphql`, in a request header.
- It is never written to a file, an image, a URL or a log.
- Error messages omit private repository names and commit totals, because logs in a public repository are public.

## What CommitCity can and cannot detect

| Situation | Detected? |
| --- | --- |
| A request fails or returns an error | Yes. The run stops |
| GitHub's total is higher than the commits it itemises, such as with over 100 repositories | Yes. The range is split; if a day stays incomplete, the run stops |
| The token loses access and every past day drops to zero | Yes, when the previous image is an SVG with the same settings. The run stops |
| The token cannot see some repositories | **No.** GitHub leaves them out of both the total and the list, so the figures still match |

A matching total therefore means the response was complete for what the token can see. It does not prove that the token sees everything.

## Which commits are counted

GitHub decides, [by these rules](https://docs.github.com/en/account-and-profile/reference/profile-contributions-reference). A commit counts when:

- its author email is linked to your account;
- it is in a standalone repository, not a fork;
- it is on the default branch or `gh-pages`;
- you are a collaborator, a member of the owning organization, or have forked the repository or opened an issue or pull request in it.

**Bots.** Commits authored by a bot account, including CommitCity's own, belong to the bot and are not counted. Automation that commits under your name and email looks the same as your own work, so leave those repositories out with `exclude-repos`.

**Time zones.** GitHub assigns each commit to a day using the time zone recorded in the commit, so a late-night commit appears on your local date. CommitCity keeps those dates unchanged. The [`timezone`](CONFIGURATION.md#time-zone) option only decides which date is today, and so where the window ends.

**Many repositories.** GitHub lists at most 100 repositories per request. When a range has more, CommitCity splits it into shorter ranges until every commit is accounted for. If a single day is still incomplete, the run fails.
