# Changelog

This project follows [semantic versioning](https://semver.org).

## [1.0.0] - 2027-01-01

First stable release. The code is the same as in 1.0.0-rc.1, which has since passed a run started by the daily schedule.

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
