---
status: accepted
date: 2027-01-01
decision-makers: Arda
---

# The floor is drawn with light, at the resolution of the screen

Qualifies [ADR-0063](0063-floor-canvas-game.md), which left day and night out.

## Context and Problem Statement

The floor was built from pixel characters of 16 by 24 cells and flat colours. It looked the same at noon and at midnight, apart from the sky in two small windows. On a large screen the room was stretched, and in the small panel it was a picture four times too big, squeezed until the floorboards flickered.

## Decision Outcome

Still a 2D canvas, still no image files, no library, and no build step. Every shape is drawn by code.

1. **People are drawn with curves**, not cells. One character has one drawing for each pose, direction, and frame. The avatars, the Person sheet, and the empty room use the same drawing.
2. **One pixel drawn is one pixel shown**, up to a display scale of 200%. The browser is asked how many pixels of the screen the canvas covers. Counted from the CSS size, that number was off by one in 12 of the 20 window sizes and scales measured on 0.17.0, and one is enough to blur the whole picture. The room and the people are painted for the current zoom and screen, then kept. The room is painted again when the zoom, the doors, a rug, the sign, or the light changes. That takes 3 to 14 ms, and a normal frame copies it.
3. **The light follows the clock of the computer.** `lightFor(hour)` gives the sky, the colour of the air, the sun through the windows, and how far the lamps are on. It is pure and tested for jumps. The whole room is multiplied with a picture of the light: the colour of the air, plus each lamp, each screen at work, and a weak light around every person so that nobody is lost in the dark.
4. **The canvas is opaque** and has the colour of the page. Multiplying needs something under every pixel. Before this, the walls had a pale outline at night.
5. **The drawing is split** into `floor-paint.js` (brushes), `floor-room.js` (what stands still), `floor-things.js` (furniture, the table, and light sources), and `floor-people.js`. `floor-game.js` keeps the loop, the camera, the labels, and input.
6. **What stands on the table is laid out by pure code** (`tableThings`), and a test checks that nothing overlaps or hangs over the edge. The fifth seat moved for that.

### Alternatives

- **WebGL, or a library such as PixiJS.** Real lights, and much more code to load and explain for a room with twelve people. Canvas 2D needs less than 1 ms for a normal frame.
- **Bought or generated sprites.** Every combination of skin, hair, and clothes would be a file, and they would not fit the furniture.

### Confirmation

`floor-iso.test.ts` checks the light, the table, the wall lamps, and the sign. `apps/demo/src/office.e2e.ts` measures the floor at noon and at night, and counts its pixels in a browser that runs at 125%. A room with twelve people at work on a 2x screen: 0.7 ms for the median frame, 6.5 ms for the slowest.
