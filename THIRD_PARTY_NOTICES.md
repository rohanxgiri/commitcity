# Third-party notices

CommitCity's own code is under the [MIT License](LICENSE). The items below keep their own licenses.

## Included in this repository

The files in `fonts/` are used under the SIL Open Font License 1.1. They were converted from the Latin WOFF2 files in the Fontsource 6.0.2 packages to TrueType, with no design changes. The original license files are kept beside them.

| Font | Copyright | License |
| --- | --- | --- |
| Gelasio 400, 600 | Copyright 2022 The Gelasio Project Authors (https://github.com/SorkinType/Gelasio) | [OFL-1.1](fonts/Gelasio-OFL.txt) |
| Inter 400, 600 | Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter) | [OFL-1.1](fonts/Inter-OFL.txt) |
| JetBrains Mono 400, 700 | Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono) | [OFL-1.1](fonts/JetBrainsMono-OFL.txt) |

SHA-256 checksums:

```
de9ca261279ce578bf42c88c3ac6e801de40018ab0f651c7dac2232aa4f8ea17  Gelasio-400.ttf
829045e04da60e89a048d05bc0d6d1f41b8e3529c66cf97662f418bbc5a5650d  Gelasio-600.ttf
6f70892d0cf9679b495cfaf1774a30959f51c3c9b6bc62f1c4610d31dab051f7  Inter-400.ttf
71d07941674aee80095de31e1fbe5498a2cb5c594f60dffdfa417e2dc298c1a7  Inter-600.ttf
bdad6be2ce2d85d6563565d2cd21bdd272e7cf9cc281bcacba0d7d61c461305b  JetBrainsMono-400.ttf
8d83983e7b8ace6fbe0d0dbbc5c00707d0b07fcb3b5f160eae69784e14f0dbd2  JetBrainsMono-700.ttf
```

## Installed from npm

These are downloaded at install time and are not part of this repository.

| Package | Used for | License |
| --- | --- | --- |
| [@resvg/resvg-wasm](https://github.com/yisibl/resvg-js) 2.6.2 | Drawing GIF frames | [MPL-2.0](https://www.mozilla.org/MPL/2.0/) |
| [typescript](https://github.com/microsoft/TypeScript) | Development only | Apache-2.0 |
| [@types/node](https://github.com/DefinitelyTyped/DefinitelyTyped) | Development only | MIT |

## CommitCity Studio

The website in `apps/studio` installs these from npm. Its pages deliver the fonts above, Archivo, and `@resvg/resvg-wasm` to browsers, unmodified.

| Package | Used for | License |
| --- | --- | --- |
| [@resvg/resvg-wasm](https://github.com/yisibl/resvg-js) 2.6.2 | Drawing GIF frames in the browser | [MPL-2.0](https://www.mozilla.org/MPL/2.0/) |
| [Archivo](https://github.com/Omnibus-Type/Archivo), via Fontsource | Interface font. Copyright 2020 The Archivo Project Authors | [OFL-1.1](https://openfontlicense.org) |
| [next](https://github.com/vercel/next.js), [react, react-dom](https://github.com/facebook/react) | Website framework | MIT |
| [tailwindcss](https://github.com/tailwindlabs/tailwindcss) | Styles, at build time | MIT |
| [@playwright/test](https://github.com/microsoft/playwright) | Development only | Apache-2.0 |
| [@axe-core/playwright](https://github.com/dequelabs/axe-core-npm) | Development only | MPL-2.0 |
