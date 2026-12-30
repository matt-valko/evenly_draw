# Evenly Drawn

A drawing app for graphic design, built for people with hand tremors. It runs on your own computer, needs no account and has nothing to install besides a browser.

## On a Mac

1. On this page, press the green **Code** button, then **Download ZIP**.
2. Open the ZIP from your Downloads folder to unpack it.
3. In the new folder, double-click `index.html`. The app opens in your browser. Nothing needs installing.

Keep the folder in one place: your saved designs belong to the browser and the folder's location. Use **My designs**, then a full backup, before you move it.

## Start it

Double-click `index.html`, or run it as a local website (needs [Node.js](https://nodejs.org) 20 or newer):

```bash
npm start
```

Then open <http://localhost:4321>. Only your own computer can reach it. The two ways of starting keep separate designs, so pick one and stick with it.

To draw on a tablet on the same Wi-Fi, run this and open the address it prints:

```bash
npm run tablet
```

While that runs, anyone on the network can load the app, but designs stay on the device that made them.

## What it does

- **Draw:** shake is filtered out, and rough circles, boxes, triangles, stars, lines and zigzags become clean shapes. Every guess can be overruled, including "As I drew it".
- **Make in area:** drag a box, tap two corners or pick a preset place. Then choose a shape or type a request such as `5 lines`, `3 red circles in a row` or `3 by 4 grid of squares`.
- **Templates:** start from a ready-made one, or press **Save as template** on any design or selected piece. Each use is a fresh copy, so the template never changes. A template can also be added to the page you are on.
- **Quick changes:** press **Select** to edit every word, swap a color everywhere or replace pictures from a list, without touching the page.
- **My designs:** every design is saved in the browser as you work. **Make a copy** keeps the original safe.
- **Pictures, fonts and colors:** add, drop or paste photos and logos, use six bundled fonts, and keep your own colors.
- **Tablets:** two fingers zoom and move, a resting palm is ignored, and once a pen is used only the pen draws.
- **Magnifier:** a steadied, enlarged view beside the pointer. Presses land on its cross instead of the shaky pointer.
- **Reshape:** bend any shape or line with a few large points, by dragging or with arrow buttons.
- **Crop:** the frame stays still while you drag, zoom or nudge the photo inside it. Frames can be plain, rounded, a circle, heart, star and more. Exports leave out the hidden part of the photo; saved design files and backups keep it so you can re-crop.
- **Other sizes:** **Make a copy** can turn one design into several formats at once. Backgrounds, bands and borders fit the new page, and words are scaled and rearranged. Check each result, as very different shapes may need a touch-up.
- **Effects:** shadows and glows, blends between two colors (or fading to nothing), and see-through shapes, words and pictures. The page background can be blended too.
- **Lock in place:** a locked item cannot be picked, moved or deleted by accident.
- **Smooth:** takes the shake out of anything already on the page, one item or many. Turn it up or down, and keep corners sharp or round them.
- **Make equal:** matches size, width, height, line thickness, angle and gaps to the average, biggest or smallest of what you select.
- **Tidy up:** straightens, matches sizes, lines up and spaces what you select.
- **Steadiness:** trace one line and the app suggests settings for your hand.
- **Forgiving input:** large buttons, generous grab areas, accidental double presses and tiny movements ignored, accidental lifts rejoined, and an option to draw without holding the button.
- **Export:** SVG, PNG, JPG and PDF. In SVG, words can be saved as shapes (identical everywhere) or as text.

Everything stays on your computer, with one exception: the optional **Speak** button uses the browser's speech service, and some browsers (including Chrome) send that audio to their maker.

## Limits

- Arial, Times and Courier, and letters the bundled fonts lack (such as Cyrillic), stay as text in SVG and depend on the fonts of whoever opens it. A PDF with such letters is saved as a sharp picture.
- Designs live in one browser. Clearing its site data removes them, so use **My designs > Back up all designs and templates** now and then. Open that file on any computer to bring everything back; nothing already there is replaced.
- Soft shadows and glows are an SVG filter. Some design apps ignore filters and show the shadow without its blur. The Crisp shadow is plain shapes and works everywhere, except on see-through logos.
- Logos in SVG format are placed as pictures, not editable shapes.
- Typed requests follow a fixed vocabulary of shapes, colors, counts and layouts; it is not an AI model.

## Code

Plain JavaScript with no build step. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how it fits together, and [CONTRIBUTING.md](CONTRIBUTING.md) how to run the tests and make changes.

## License

[MIT](LICENSE). The bundled fonts and opentype.js have their own licenses, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
