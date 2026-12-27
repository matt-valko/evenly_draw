# Steady Draw

A drawing app for graphic design, built for people with hand tremors. It runs on your own computer, needs no account and has nothing to install besides a browser.

## Start it

Double-click `index.html`, or run it as a local website (needs [Node.js](https://nodejs.org) 20 or newer):

```bash
npm start
```

Then open <http://localhost:4321>. Only your own computer can reach it. Designs save automatically in the browser; use **Save** to keep a file. The two ways of starting keep separate auto-saves.

## What it does

- **Draw:** shake is filtered out, and rough circles, boxes, triangles, stars, lines and zigzags become clean shapes. Every guess can be overruled, including "As I drew it".
- **Make in area:** drag a box, tap two corners or pick a preset place. Then choose a shape or type a request such as `5 lines`, `3 red circles in a row` or `3 by 4 grid of squares`.
- **Tidy up:** straightens, matches sizes, lines up and spaces what you select.
- **Steadiness:** trace one line and the app suggests settings for your hand.
- **Forgiving input:** large buttons, generous grab areas, accidental double presses and tiny movements ignored, accidental lifts rejoined, and an option to draw without holding the button.
- **Export:** PNG, JPG, SVG and PDF.

Everything stays on your computer, with one exception: the optional **Speak** button uses the browser's speech service, and some browsers (including Chrome) send that audio to their maker.

## Limits

- PDF text uses standard fonts. Text outside Western European letters is exported as a sharp picture instead.
- Typed requests follow a fixed vocabulary of shapes, colors, counts and layouts; it is not an AI model.

## Code

`js/geometry.js` filters tremor and recognizes shapes, `js/shapes.js` holds shapes, requests and tidying, `js/export.js` writes files, and `js/app.js` is the interface. Run `npm test` for the tests.
