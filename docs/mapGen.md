# Cave generation — `src/algo/mapGen.ts`

`cave()` builds cave outlines in four simple steps: fill a grid with noise,
smooth it, find the edge of the cave shape, and trace that edge into closed loops.

It takes five inputs:

| Input | What it means |
| --- | --- |
| `cell` | Size of one grid cell in world units. |
| `box` | Rectangle of the world to generate. |
| `seed` | Seed for the noise. Same seed gives the same map. |
| `iterations` | How many smoothing passes to run. Default is `2`. |
| `featureSize` | Size of a noise blob in world units. Default is `max(cell.w, cell.h) * 1.6`. |

The grid has one sample per lattice point:

```
cols = ceil(width  / cell.w) + 1
rows = ceil(height / cell.h) + 1
```

All state is created fresh inside each run.

---

## 1. Fill the grid with noise

Each grid point gets one simplex noise value in `-1…1`, mapped to `0…1`:

```ts
value = (noise(x * frequency, y * frequency) + 1) / 2
```

- Sampling is done in world space, so changing `cell` does not change the size
  of the noise features.
- Points on the outer border are set to `1` (above the `0.5` cutoff), which
  encourages contours to close inside the map instead of running off the edge.
- Values are stored in one flat `Float32Array` at `row * cols + col`.

---

## 2. Smooth the field

Each pass replaces every value with a weighted average of itself and its eight
neighbours:

```
0.5   2   0.5
 2    6    2     ÷ 16
0.5   2   0.5
```

- `ApplyRule` is unrolled: no loops, and missing neighbours on the border are
  skipped while the weight total is reduced to match.
- The grid is updated **in place** (`grid[i] = ApplyRule(...)`). This means a
  cell may read neighbours that were already updated earlier in the same pass.
- Repeating the average blurs the noise, rounds off sharp corners, shrinks tiny
  blobs, and merges blobs that are close together.
- Because the weights are positive and add up to `1`, an area that is all above
  `0.5` stays above `0.5`, and an area that is all below stays below. Smoothing
  does not create isolated speckles. It only blurs the boundary.

---

## 3. Find the boundary (marching squares)

Every small grid square (cell) has four corner values, `h1…h4`. Each corner is
marked high (`> 0.5`) or low (`<= 0.5`), giving a 4-bit case number `0…15`:

```
p1 ●────● p2        p1 = top-left,     p2 = top-right
   │    │           p3 = bottom-right, p4 = bottom-left
p4 ●────● p3
```

Each case decides which two cell edges the contour crosses:

| Case | High corners | Contour crosses |
| --- | --- | --- |
| 0 | none | nothing |
| 1 | p1 | top, left |
| 2 | p2 | right, top |
| 3 | p1,p2 | right, left |
| 4 | p3 | bottom, right |
| 5 | p1,p3 | two lines: top–left and bottom–right |
| 6 | p2,p3 | bottom, top |
| 7 | p1,p2,p3 | bottom, left |
| 8 | p4 | left, bottom |
| 9 | p1,p4 | top, bottom |
| 10 | p2,p4 | two lines: right–top and left–bottom |
| 11 | p1,p2,p4 | right, bottom |
| 12 | p3,p4 | left, right |
| 13 | p1,p3,p4 | top, right |
| 14 | p2,p3,p4 | left, top |
| 15 | all | nothing |

Cases 5 and 10 are ambiguous. The code always draws two separate line segments
for them; it does not check the cell centre to decide whether the shape is
connected.

### Where on an edge is the crossing?

The crossing is placed where the value would be `0.5`, interpolating between the
two corner values:

```ts
t = (0.5 - hStart) / (hEnd - hStart)
```

So the crossing is closer to whichever corner is closer to `0.5`.

Each grid edge gets an integer id instead of a string key:

```
vertical edge:   (row * cols + col) << 1
horizontal edge: ((row * cols + col) << 1) | 1
```

Both cells that share an edge produce the same id, so their crossing points
match automatically. Coordinates are stored once in `px` and `py` arrays.

---

## 4. Trace closed loops

Each crossing connects to two neighbours, so the segments form a graph where
every point has degree 2. The code stores the graph as `n1` and `n2` arrays
(two neighbour ids per edge id).

To find loops:

1. Start at an unused crossing.
2. Repeatedly move to the neighbour that is not the point we just came from.
3. Stop when we return to the start (closed loop) or hit a dead end.

Only closed loops with more than 4 points are kept. Tiny artifacts and open
chains are discarded.

---

## 5. Result

`cave()` returns `{ closed: vec2[][] }` — a list of closed polygons in world
coordinates. The loops have no guaranteed clockwise or counter-clockwise order.

---

## 6. Cost

The work is roughly proportional to the number of grid points:

- Noise: one lookup per grid point.
- Smoothing: `iterations` times the number of grid points.
- Marching squares: one check per cell (`rows-1` by `cols-1`).
- Loop tracing: one step per crossing.

Memory is one `Float32Array` for heights plus `px`, `py`, `n1`, `n2`, and
`visited` arrays sized to twice the number of grid points.

---

## 7. Things to be aware of

- **Smoothing is in place.** Results depend a little on scan order.
- **The border only starts at `1`.** Smoothing still processes border cells, so
  the border can drift. If it drops below `0.5`, the contour can reach the edge
  and that loop is discarded as an open chain.
- **Ambiguous cases always split.** Cases 5 and 10 make two separate contours.
- **Small loops are dropped.** Closed loops with 4 or fewer points are ignored.
- **`const grid` shadows the imported `grid` type.** Legal, but easy to confuse.
