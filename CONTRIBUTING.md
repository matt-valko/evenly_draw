# Contributing

You need [Node.js](https://nodejs.org) 20 or newer. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first, above all the rules for shaky hands.

## Tests

The unit tests need nothing installed and take a second:

```bash
npm test
```

The browser tests start the app and use it like an unsteady hand would. Install the tools once:

```bash
npm install
```

```bash
npx playwright install chromium
```

Then run them. They take about half a minute:

```bash
npm run test:browser
```

`npm run test:all` runs both. The PDF comparison also needs `pdftoppm` from Poppler (`brew install poppler` on a Mac) and is skipped without it.

| Where | What it covers |
| --- | --- |
| `test/geometry.test.js` | Removing tremor and recognizing shapes, using made-up shaky strokes |
| `test/shapes.test.js` | Making, tidying, equalizing, smoothing, resizing, opening files, SVG and PDF structure |
| `test/browser/*.test.js` | The real app, one file per area |
| `test/browser/export.test.js` | Exports designs as SVG, PDF and PNG and compares them pixel by pixel |
| `test/browser/harness.js` | Starts the app and holds helpers such as `shaky`, `drag` and `place` |

Steps in a browser test share one page and run in order. A test also fails if the app logs an error.

## Changes

- Add a test with every fix or feature.
- Keep the app free of runtime dependencies and build steps. The packages in `package.json` are for tests only.
- Bundled files need a license that allows sharing, listed in `THIRD_PARTY.md`.

What you contribute is shared under the [MIT license](LICENSE).
