# CommitCity

Your daily commits, drawn as a city skyline for your GitHub profile. Each day is one plot, and the building on it is as tall as that day's commit count. Days without commits become small parks.

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme:dark)" srcset="examples/commitcity-graphite.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="examples/commitcity-paper.svg">
  <source media="(prefers-color-scheme: dark)" srcset="examples/commitcity-graphite.gif">
  <img alt="Example CommitCity skyline built from synthetic data" src="examples/commitcity-paper.gif" width="100%">
</picture>

A GitHub Actions workflow redraws the city every day. There is no server, no account to create, and no token to renew for public repositories.

> Every image on this page uses synthetic demo data.

## Quick start

> **Release candidate:** `v1` is not out yet. Until then, replace `@v1` with `@v1.0.0-rc.1` in the examples.

You need a [profile repository](https://docs.github.com/en/account-and-profile/how-tos/profile-customization/managing-your-profile-readme): a public repository with the same name as your username.

**1. Add the workflow.** Create `.github/workflows/commitcity.yml` in that repository:

```yaml
name: CommitCity

on:
  schedule:
    - cron: '17 2 * * *'
  workflow_dispatch:

permissions:
  contents: write

jobs:
  generate:
    uses: rohanxgiri/commitcity/.github/workflows/generate.yml@v1
    with:
      theme: auto
      days: 30
      animation: true
```

**2. Run it once.** Open **Actions → CommitCity → Run workflow**. It commits four images to `assets/`.

**3. Add the city to your README.** Paste this where you want it:

```html
<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme:dark)" srcset="assets/commitcity-graphite.svg">
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commitcity-paper.svg">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commitcity-graphite.gif">
  <img alt="CommitCity: my daily commits as a city skyline" src="assets/commitcity-paper.gif" width="100%">
</picture>
```

Visitors see Graphite in dark mode and Paper in light mode. Anyone who prefers reduced motion gets a still image. If you change the theme or folder, the run's summary page shows the matching snippet.

## Themes

| Graphite | Terminal | Paper |
| --- | --- | --- |
| ![Graphite theme](examples/commitcity-graphite.gif) | ![Terminal theme](examples/commitcity-terminal.gif) | ![Paper theme](examples/commitcity-paper.gif) |
| Modern towers, thin outlines, amber windows | Buildings made of characters | Classical façades drawn in ink and terracotta |

## Reading the city

- **Height is the data.** The highest point of a building marks its commit count. Roofs and spires are drawn inside that height, never on top of it.
- **Equal counts are equally tall** anywhere in the image. The exact count is printed under each plot.
- **Building styles** come from the height and the date. They carry no other meaning.
- **The scale is relative to your busiest day**, which always reaches the top. The default square-root scale keeps quiet days visible next to busy ones, and the image names the scale it uses.
- **The window rolls.** A 30-day city always shows the latest 30 days. Today's building is still growing, because the day is not over.

## Options

Add any of these under `with:`.

| Option | Default | Values |
| --- | --- | --- |
| `username` | repository owner | Any GitHub username |
| `theme` | `auto` | `auto` (Graphite and Paper), `graphite`, `terminal`, `paper`, `all` |
| `days` | `30` | 1 to 90. Ranges over 31 days wrap into rows |
| `scale` | `sqrt` | `sqrt`, `linear` |
| `animation` | `true` | `true`, `false` |
| `duration` | `3` | Construction time, 1 to 6 seconds |
| `format` | `auto` | `auto`, `svg`, `gif`, `both` |
| `output-dir` | `assets` | A folder inside your repository |
| `show-counts` | `true` | `true`, `false` |
| `show-stats` | `true` | `true`, `false` |
| `exclude-repos` | none | `owner/name`, separated by commas or spaces |
| `include-private` | `false` | Read [the warning](docs/AUTHENTICATION.md#private-repositories) first |
| `publish-branch` | current branch | Keep images on [their own branch](docs/CONFIGURATION.md#repository-size) |
| `replace-history` | `false` | With `publish-branch`, keep only the latest images |

Daily animated images add roughly 200 MB a year to your repository's history. [Repository size](docs/CONFIGURATION.md#repository-size) shows how to avoid that.

[Configuration](docs/CONFIGURATION.md) covers these in detail, along with using the action in your own job.

## What counts as a commit

CommitCity uses GitHub's own commit contributions. Issues, pull requests and reviews are never included. GitHub counts a commit when it is on a repository's default or `gh-pages` branch, the repository is not a fork, and the author email is linked to your account.

If a response is incomplete or a request fails, CommitCity stops and leaves your current images in place. [Authentication and data](docs/AUTHENTICATION.md) has the full rules, including time zones and what CommitCity cannot detect.

## Run it locally

You need Node.js 24 or newer. The commands are the same on Windows, macOS and Linux:

```sh
npm ci
node src/cli.ts --demo --theme all --days 30
```

Images are written to `dist/`. Add `--format both` for GIFs, or run `node src/cli.ts --help` for every option.

**Windows PowerShell:** run `node src/cli.ts` directly, as above. PowerShell removes the bare `--` that `npm start -- --demo` relies on. `npm run demo` and `npm run demo:gif` need no arguments and work everywhere.

## More

- [Studio](docs/STUDIO.md): the website for exploring any period and generating this setup. Not deployed yet.
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Security](SECURITY.md)

## License

[MIT](LICENSE). The bundled fonts and dependencies keep their own licenses; see [third-party notices](THIRD_PARTY_NOTICES.md).
