# Contributing

Bug reports, documentation fixes and focused improvements are welcome. For a new theme or option, open an issue first.

## Set up

You need Node.js 24 or newer and Git. Nothing else is required on Windows, macOS or Linux.

```sh
npm ci
npm run check      # type check and tests
npm run demo       # still images in dist/
npm run demo:gif   # still images and GIFs in dist/
npm run examples   # refresh the README images
```

Node runs the TypeScript directly, so there is no build step.

## Layout

| Path | Purpose |
| --- | --- |
| `action.yml`, `src/action.ts` | GitHub Action |
| `.github/workflows/generate.yml` | Reusable workflow |
| `src/cli.ts` | Local command |
| `src/config.ts` | Option validation, shared by both |
| `src/github.ts`, `src/data.ts` | Fetching and daily totals |
| `src/layout.ts` | Scales, positions and animation timing |
| `src/architecture.ts`, `src/themes.ts`, `src/render.ts` | Drawing |
| `src/animation.ts`, `src/frames.ts`, `src/gif.ts` | Rasterizing and GIF encoding. `frames.ts` and `gif.ts` also run in browsers, so they use no Node APIs |
| `src/output.ts`, `src/history.ts`, `src/publish.ts` | Replacing files, checking against the last image, and committing |
| `scripts/live-check.ts`, `test/caller/` | Live test |
| `apps/studio/` | The website, a separate package. See [docs/STUDIO.md](docs/STUDIO.md) |

Contributions are accepted under the [MIT License](LICENSE).

## Rules that protect the data

- A building's highest point is its value. Never draw above it.
- The same input must produce the same bytes.
- Never draw incomplete data. Fail and keep the previous images.
- Never print tokens, private repository names or private counts.
- Keep dependencies to a minimum.

Look at the images after any visual change. Try all three themes, 14 and 90 days, and data with zeros and one very large day.
