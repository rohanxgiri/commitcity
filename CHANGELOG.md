# Changelog

This project follows [semantic versioning](https://semver.org).

## [Unreleased]

### Added

- CommitCity Studio, a website in `apps/studio` for exploring public commit history. It is separate from the Action and never installed with it. See [docs/STUDIO.md](docs/STUDIO.md).
- Engine support for calendar months and exact date ranges, a compact layout for phones, and stable error codes. Existing images are byte-for-byte unchanged.
- Studio builds the city when it comes into view, with pause, replay and speed controls, and fades between themes and dates.
- Studio's recent ranges follow the visitor's own date and refresh while the page is open.

## [1.0.0] - 2027-01-01

First stable release.

### Added

- `timezone` decides which date is today. The default stays UTC.
- `loop` and `hold`: the animation now repeats, with a 12-second rest on the finished city. Set `loop: false` to play it once.
- The image shows when it was last updated, and each run's summary shows when it checked.

### Changed

- The documented schedule refreshes every six hours instead of once a day.
- A refresh that finds the same days, counts and settings commits nothing.
- GIFs start with the finished city for one frame, so places that do not play them no longer show an empty street.

### Fixed

- The release guide protected `v1` as well, which would have stopped later releases from moving it.

## [1.0.0-rc.1] - 2026-12-31

### Added

- GitHub Action and reusable workflow with daily updates.
- `auto` theme: Graphite in dark mode, Paper in light mode.
- Houses, apartments, shops, offices, skyscrapers and parks, with a separate architecture for each theme.
- Multi-row layout for ranges over 31 days.
- Optional dedicated image branch that keeps only the latest images.
- MIT license.
- Options to hide counts and totals, and to include private repositories.
- Retries for network errors and rate limits.

### Changed

- GIFs no longer need FFmpeg or a separate SVG converter. They are sharper and about a fifth to a quarter of the previous size.
- The busiest day now reaches full height. The axis was previously rounded up.
- Graphite and Paper no longer fall back to a monospace font.
- Private repositories are excluded by default.
- Ranges with more than 100 repositories are fetched in parts instead of failing.

### Fixed

- Visitors who set GitHub to a fixed dark theme saw the still image instead of the animation.
- Long, large or multi-theme animations could run out of memory.
- A token that lost access could replace a city with an empty one.
- A failed update could leave a mix of old and new images.
- npm commands in PowerShell now explain why arguments went missing.
