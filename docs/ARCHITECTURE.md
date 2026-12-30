# How Evenly Drawn works

Plain JavaScript, no build step and no runtime dependencies. `index.html` loads each file in `js/` as an ordinary script, so the app also opens by double-clicking. That is why the files are not ES modules: browsers block those on `file://`. Each file defines one global, and exports the same object to Node for the tests.

| File | Global | Job |
| --- | --- | --- |
| `js/geometry.js` | `Geo` | Removes tremor from strokes and recognizes shapes. Pure math. |
| `js/shapes.js` | `Shapes` | The object model: outlines, making shapes in an area, typed requests, tidying, making equal, smoothing, reshaping, other page sizes, checking opened files. |
| `js/export.js` | `Exporter` | SVG markup for the screen, and SVG, PNG, JPG and PDF files. |
| `js/fonts.js` | `Fonts` | Loads the bundled fonts and turns words into outlines. |
| `js/library.js` | `Library` | Designs, templates and pictures in IndexedDB; full backup and restore. |
| `js/templates.js` | `Templates` | The ready-made designs. |
| `js/app.js` | none | The interface. |
| `server.js` | | Small static server that serves only the app's own files. |

`js/opentype.js` and `js/fontdata.js` are third-party (see `THIRD_PARTY.md`). Do not edit them.

## A design

A design (`Doc`) has a page size, a page color and a list of objects from back to front. An object (`Shape`) stores its middle, size and turn, plus a kind such as `rect`, `path` or `text`. Both types are described in full at the top of `js/shapes.js`.

- Path points are stored relative to the object's box, from -0.5 to 0.5, so moving or resizing never touches them.
- Pictures are stored once in `Shapes.assets`. Objects hold only the picture's id.
- `Shapes.outline(o)` is the single source of every shape. The screen, SVG and PDF all use it.
- `Shapes.cleanDoc` checks everything that comes from a file or from storage. Values end up in SVG markup, so nothing may skip it.

## From a shaky stroke to a shape

1. `Geo.steady` filters by time. Tremor is a 4-12 Hz oscillation, so this removes most of it whatever the drawing speed.
2. `Geo.polish` filters along the length of the line and keeps deliberate corners.
3. `Geo.recognize` fits lines, ellipses, rectangles, polygons and stars. It returns every plausible reading and a best guess. The app draws the guess and offers the others as buttons.

The raw stroke is kept until the next one, so another reading or smoothing setting can be applied afterwards. `Shapes.smoother` does the same kind of smoothing for objects that are already on the page.

## The interface

State is a handful of variables at the top of `js/app.js`. `render()` redraws the page and the side panel from them. Every button carries `data-act="name:arg"`, which runs `ACT[name](arg)`. An action changes the state and then calls `done('What happened.')`, which records an undo step, saves, tells the person and redraws.

Undo keeps up to 200 copies of the design as text.

### Rules for shaky hands

Keep to these when adding anything:

- Every drag has a button that does the same job. Nothing needs a steady drag, a double-click, a right-click or a hover.
- Buttons are large, and a release slightly outside still counts. A quick second press on the same button or the same spot is ignored.
- Drags follow a calmed pointer, and movements under the "Ignore small movements" setting do nothing.
- Everything can be undone. Deleting something saved takes two separate presses.
- Say what happened in plain words. No jargon in the interface.

## Saving

The open design is written to `localStorage` after every change and, with all other designs, to IndexedDB. Nothing is sent anywhere. The one exception is the optional **Speak** button, which uses the browser's own speech service.

The app was first called Steady Draw. The storage names still say `steady-draw`, because renaming them would hide everything people have saved. Files and backups made under the old name still open.

## Exporting

- **SVG** uses the same markup as the screen, with words turned into outlines unless text is asked for.
- **PDF** is written by hand in `pdfPage` and `assemble`, with real shapes and words. PDF has no blur, so soft shadows are placed as small see-through pictures.
- **PNG and JPG** are the SVG drawn on a canvas.
- Cropped photos are cut down first, so the hidden part never leaves the computer in an exported file. Saved design files and backups do keep it.

## Adding things

**A shape:** add it to `KINDS` and `outline` in `js/shapes.js`, to `shapeIn` so it can be made in an area, to the words in `parse`, and to the tiles in `js/app.js`. If it can be bent or smoothed, add it to `canReshape` and `canSmooth`.

**An effect:** store it on the object, check it in `cleanEffects`, draw it in `bodySVG` or `objSVG`, and draw the same in `pdfPage`. Add it to `test/browser/export.test.js`, which compares the formats.

**A template:** add an entry to `LIST` in `js/templates.js`. The tests check it in several page sizes.
