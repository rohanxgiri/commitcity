# Configuration

Every option has a default, so an empty `with:` block works. An invalid value stops the run before anything is written.

## Files

Images are named `commitcity-<theme>.svg` and `commitcity-<theme>.gif`. The names do not change between runs, so your README never needs updating.

| `animation` | `format` | Output |
| --- | --- | --- |
| `true` | `auto` | SVG and GIF |
| `false` | `auto` or `svg` | SVG only |
| `true` | `svg` | SVG only |
| `true` | `gif` | GIF only, without a reduced-motion still |

GIFs play once and stop on the finished city.

`output-dir` must be a relative folder made of letters, numbers, `.`, `_`, `-` and `/`. Absolute paths, `..`, `.git`, `.github` and symbolic links are refused. CommitCity writes and commits only its own files in that folder. If you switch themes, delete the old images yourself.

## Ranges

14, 30, 60 and 90 days are the designed views, and any number from 1 to 90 works. Longer ranges wrap into rows that share one scale.

365 days is not supported. At a size where counts stay readable, it would need twelve rows and an animation several times larger.

## Scales

`sqrt` draws a day at `sqrt(commits / busiest day)` of full height. `linear` uses `commits / busiest day`. With 100, 25 and 1 commits, that is 100%, 50% and 10% for `sqrt`, or 100%, 25% and 1% for `linear`.

## Schedule

`cron: '17 2 * * *'` means 02:17 UTC daily. GitHub does not guarantee the start time, and runs can be delayed or dropped at busy times such as the start of an hour. Runs in the same repository never overlap. If several are waiting, GitHub keeps only the newest.

## Repository size

Visitors only download the current images, but Git keeps every old version. GIFs barely compress between versions, so daily updates add up:

| Setup | Added per year | Trade-off |
| --- | --- | --- |
| Default: two animated themes | about 200 MB | Works with the simplest README markup |
| One animated theme | 80 to 120 MB | No automatic dark and light switch |
| `animation: false` | about 3 MB | Still images only |
| `publish-branch` with `replace-history` | almost nothing | Force-pushes one dedicated branch; needs full image URLs |

These come from simulated daily updates of a busy 30-day profile. Quieter profiles add less. GitHub recommends keeping a repository under 10 GB.

**Keep only the latest images.** This stores the images on a branch of their own with a single commit:

```yaml
    with:
      publish-branch: commitcity
      replace-history: true
```

CommitCity force-pushes only that branch. It refuses if the branch is your default or checked-out branch, or contains any file it did not create. GitHub removes the replaced commits in its own time. After the first run, copy the new README snippet from the run's summary page, because the image addresses change.

`publish-branch` also works alone. It then adds normal commits, which keeps your main branch's history tidy but does not reduce the total size.

CommitCity never rewrites history unless you set `replace-history`.

## Using the action directly

Use the action when you want your own steps in the same job. It writes the images, and commits them only when `commit` is `true`.

```yaml
steps:
  - uses: actions/checkout@v7
  - uses: rohanxgiri/commitcity@v1
    id: city
    with:
      theme: terminal
      commit: true
```

It accepts every option in the README, plus:

| Input | Default | Purpose |
| --- | --- | --- |
| `token` | built-in token | Reads contributions |
| `commit` | `false` | Commit and push the images |
| `demo` | `false` | Labelled synthetic data, with no API request |

| Output | Value |
| --- | --- |
| `files` | JSON array of image paths |
| `output-dir` | Folder that holds them |
| `committed` | `true` when a commit was pushed |
| `total-commits` | Commits shown in the image |

Complete workflows are in [`examples/workflows`](../examples/workflows).

## Pinning a version

`@v1` follows compatible updates. For a fixed version, use a full commit SHA. The reusable workflow always runs the code from the same commit as the workflow file.
