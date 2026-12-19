# Cave generation — `src/algo/mapGen.ts`

How the caves in Veilstrike are built: a continuous noise field, smoothed by a
weighted cellular-automata pass, then turned into closed polygons with marching
squares and stitched back into loops.

Everything lives in one exported function, `cave`, which takes the cell size, the
world box, a noise seed, the number of smoothing passes, and a feature size, and
returns the closed contours it found.

| Type | Definition | Used for |
| --- | --- | --- |
| `grid` | `{ w: number, h: number }` | cell size in world units |
| `BB` | `{ v1: vec2, v2: vec2 }` | axis-aligned world bounds |

---

## 1. Pipeline at a glance

```
        §3 noise            §4 smoothing            §5 marching squares        §6 loops
  ┌──────────────────┐   ┌──────────────────┐   ┌──────────────────────┐   ┌─────────────────┐
  │ lattice samples  │   │ iterations ×     │   │ (rows-1)×(cols-1)    │   │ integer edge    │
  │ simplex, 0..1    │──▶│ unrolled 3×3     │──▶│ cells, threshold     │──▶│ ids + adjacency │
  │ Float32Array     │   │ average (in-place│   │ 0.5, lerped edges    │   │ walk → loops    │
  └──────────────────┘   └──────────────────┘   └──────────────────────┘   └─────────────────┘
```

All per-call state is local to `cave()`; nothing is shared between calls.

---

## 2. Tunables

| Parameter | Default | Effect |
| --- | --- | --- |
| `cell` | — | World-unit spacing of the sampling lattice. Smaller = finer contours, more memory/time. |
| `box` | — | Region to fill. Contours are generated for this rectangle only. |
| `seed` | `0` | Passed straight to `makeNoise2D`. Same seed ⇒ identical map. |
| `iterations` | `2` | Number of smoothing passes. `0` = raw noise (blobby/spiky), higher = rounder caves. |
| `featureSize` | `max(cell.w, cell.h) * 1.6` | World-unit size of one noise feature. Larger = wider, smoother caves; smaller = busier. |

With the current world (`-9100…9100` = 18 200 × 18 200) and the call in
`src/main.ts` — `cave({ w: 95, h: 60 }, worldSize, 5, 2)`:

```
cols = ceil(18200 / 95) + 1 = 193
rows = ceil(18200 / 60) + 1 = 305
lattice points = 193 × 305 = 58 865
marching cells = 192 × 304 = 58 368
featureSize    = max(95, 60) × 1.6 = 152 → frequency = 1/152
```

Note the field has **one sample per lattice point (corner), not per cell**, so the
fill bounds are `rows`/`cols`, and marching squares then walks `rows-1` × `cols-1`
cells over those samples.

---

## 3. Stage 1 — Simplex noise (`open-simplex-noise`)

```ts
const noise2D = makeNoise2D(seed);
grid[row * cols + col] = border
  ? 1
  : (noise2D((box.v1.x + col * cell.w) * frequency, y * frequency) + 1) / 2;
```

- `makeNoise2D(seed)` returns a pure deterministic function — **no RNG is used
  anywhere in geometry**, so a given seed always regenerates the same map.
- Noise is sampled in **world space multiplied by `frequency`**, so a "feature"
  is a fixed number of world units regardless of `cell` resolution.
- Raw output is roughly `-1…1`; the `(n + 1) / 2` mapping normalises it to
  **`0…1`**, which is the domain the smoothing and the `0.5` threshold expect.
- The outer ring of samples is written as `1` (above the `0.5` threshold) so the
  contour is biased to close inside the world edge rather than run off as an
  open chain.
- Storage is a single flat `Float32Array` of `rows * cols`, indexed
  `i = row * cols + col`. Every lattice point is sampled exactly once.

---

## 4. Stage 2 — Smoothing (continuous cellular automaton)

```ts
function ApplyRule(src, row, col): number   // weighted 3×3 average, unrolled
```

Kernel (centre 6, orthogonals 2, diagonals 0.5 — total weight 16 in the
interior):

```
     0.5  2  0.5
      2   6   2      ÷ 16
     0.5  2  0.5
```

`ApplyRule` is fully unrolled — no inner loops, no per-neighbour bounds checks.
It reads the four neighbours/`o - cols` style indices and only adds terms whose
index is in bounds (`-1` sentinel), accumulating the matching `weight` so
edges/corners stay normalised and in `0…1`.

The interior fast path is equivalent to:

```ts
( 6 * src[o]
+ 2 * (src[up] + src[down] + src[left] + src[right])
+ 0.5 * (src[up-left] + src[up-right] + src[down-left] + src[down-right])
) / 16
```

The field is smoothed `iterations` times **in place**:

```ts
for (let i = 0; i < iterations; i++)
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++)
      grid[row * cols + col] = ApplyRule(grid, row, col);
```

### Why "cellular automaton"?

This is a **continuous** CA, not the classic binary cave rule (count 8
neighbours, born with 5+, survive with 4+). Two consequences:

1. **No speckle.** Values stay in `0…1`, and the kernel is majority-preserving:
   if all nine neighbours are above `0.5` the average is above `0.5`, and if all
   nine are below it stays below. So the pass smooths thresholds without
   creating isolated flipped cells the way a binary rule can.
2. **Graded information survives.** Values carry magnitude, so later passes keep
   blending rather than only toggling bits.

It behaves like a repeated blur: each pass rounds off corners, shrinks small
features, and merges nearby blobs, which is why a couple of passes turn the raw
simplex field into rounded cave outlines.

---

## 5. Stage 3 — Marching squares

For every cell the four corner heights are read from the flat field and
thresholded at **`0.5`**:

```ts
const h1 = grid[i];              // p1 = top-left
const h2 = grid[i + 1];          // p2 = top-right
const h3 = grid[i + cols + 1];   // p3 = bottom-right
const h4 = grid[i + cols];       // p4 = bottom-left

const ind = ((h4 > 0.5 ? 1 : 0) << 3) | ((h3 > 0.5 ? 1 : 0) << 2)
          | ((h2 > 0.5 ? 1 : 0) << 1) | (h1 > 0.5 ? 1 : 0);   // 0..15
```

```
      p1 ●───────────● p2          edges:
         │  h1    h2  │              top    = p1–p2
         │            │              right  = p2–p3
      h4 │            │ h3           bottom = p3–p4
         │            │              left   = p4–p1
      p4 ●───────────● p3
```

### The 16 cases

| `ind` | High corners | Segments emitted (edge, edge) |
| --- | --- | --- |
| 0 | — | none |
| 1 | p1 | top – left |
| 2 | p2 | right – top |
| 3 | p1,p2 | right – left |
| 4 | p3 | bottom – right |
| 5 | p1,p3 ⚠ | **two**: top–left, bottom–right |
| 6 | p2,p3 | bottom – top |
| 7 | p1,p2,p3 | bottom – left |
| 8 | p4 | left – bottom |
| 9 | p1,p4 | top – bottom |
| 10 | p2,p4 ⚠ | **two**: right–top, left–bottom |
| 11 | p1,p2,p4 | right – bottom |
| 12 | p3,p4 | left – right |
| 13 | p1,p3,p4 | top – right |
| 14 | p2,p3,p4 | left – top |
| 15 | all | none |

Cases 5 and 10 are the **ambiguous saddles**. The code always resolves them by
emitting two independent segments (it never consults the cell centre to decide
whether the blob is connected). That is consistent — each cell is evaluated
independently — but it means saddles are always treated as "two separate
blobs".

### Edge crossings — integer ids and correct interpolation

Every crossing lies on a **lattice edge**, and the same edge is shared by two
adjacent cells. Instead of allocating points and matching them by string key,
each edge gets an integer id:

```
vertical   edge (col,row) → (col,row+1):  (row * cols + col) << 1
horizontal edge (col,row) → (col+1,row): ((row * cols + col) << 1) | 1
```

Both cells that touch the edge therefore produce the same id, and the crossing
coordinates are written into shared `px`/`py` arrays once. No canonical
endpoint swap is needed: the helpers always interpolate from the same lattice
point (top/left) toward the other.

The crossing is placed at the true `0.5` iso-level:

```ts
const t = (0.5 - hStart) / (hEnd - hStart);
px[id] = x0 + (x1 - x0) * t;   // hPoint (horizontal edge)
py[id] = y0 + (y1 - y0) * t;   // vPoint (vertical edge)
```

Equivalently, `t = |hStart − 0.5| / (|hStart − 0.5| + |hEnd − 0.5|)`. Because
the helpers are only called when the two heights straddle `0.5`,
`hEnd − hStart` is never zero and `t` stays in `0…1`.

`hPoint`/`vPoint` return the edge id, so the `switch (ind)` is just
`addEdge(hPoint(...), vPoint(...))` per emitted segment.

---

## 6. Stage 4 — Walking edge ids into closed loops

Marching squares output is a graph where every crossing has degree 2. The
implementation stores that graph directly, with no chains and no string keys:

```ts
const maxEdge = rows * cols * 2;
const px = new Float64Array(maxEdge);   // crossing x per edge id
const py = new Float64Array(maxEdge);   // crossing y per edge id
const n1 = new Int32Array(maxEdge).fill(-1);  // first neighbour edge id
const n2 = new Int32Array(maxEdge).fill(-1);  // second neighbour edge id
const used: number[] = [];                    // edge ids that appear in a segment
```

```ts
const addEdge = (a, b) => {
  if (n1[a] === -1) used.push(a);
  if (n1[b] === -1) used.push(b);
  if (n1[a] === -1) n1[a] = b; else n2[a] = b;
  if (n1[b] === -1) n1[b] = a; else n2[b] = a;
};
```

After marching, every used id is visited once. From the current id, the next
neighbour is whichever of `n1`/`n2` is not the previous id — a plain degree-2
walk:

```ts
for (const start of used) {
  if (visited[start]) continue;
  const ids: number[] = [];
  let prev = -1, cur = start;
  while (cur !== -1 && !visited[cur]) {
    visited[cur] = 1;
    ids.push(cur);
    const a = n1[cur], b = n2[cur];
    const next = a !== prev ? a : b;
    prev = cur;
    cur = next;
  }
  if (cur === start && ids.length > 4)
    closed.push(ids.map(id => new vec2(px[id], py[id])));
}
```

- `cur === start` means the walk returned to its origin — a **closed loop**.
  Walks that dead-end (open chains) are discarded.
- `ids.length > 4` drops tiny artifacts (the old `toPoints` filter).
- Cost is linear in the number of segments; no `concat`, `reverse`, or key
  lookup is involved.

---

## 7. Output and downstream use

`cave()` returns `{ closed: vec2[][] }` — world-space polygons with no holes and
no guaranteed winding order (the walk may emit either direction; downstream
code that cares, e.g. `navNode`, re-orients shared edges itself).

In `src/main.ts`:

```ts
const { closed } = cave(gridSize, worldSize, 5, 2);

for (const poly of closed) {
  const color = ((Math.random() * 0x1000000) << 8) | 0xff;  // colour only, not geometry
  const obj = new gameObj(poly, color);
  cam.fixedObj.inset(obj, obj.boundingBox);
}
```

- `gameObj` triangulates the polygon with **earcut** (`_triangle`) and caches its
  signed area and bounding box.
- The object is inserted into the static `cam.fixedObj` quadtree, so the camera
  only draws caves whose bounding box intersects the view.
- The same contours are then fed to `navMesh(...)` to build the navigation
  cells, and the camera grid is drawn as debug lines.

---

## 8. Complexity

Using the current call (193 × 305 lattice, 2 passes):

| Step | Cost |
| --- | --- |
| Noise sampling | `rows × cols` = 58 865 calls |
| Smoothing | `iterations × rows × cols` = 2 × 58 865 ≈ 118 k `ApplyRule` calls (≤ 9 MACs each) |
| Marching squares | `(rows-1) × (cols-1)` = 58 368 cell dispatches |
| Loop walk | O(1) per crossing, O(n) total |

Memory (for the current size):

| Buffer | Size |
| --- | --- |
| `grid` (`Float32Array`) | 58 865 × 4 B ≈ 230 KB |
| `px`, `py` (`Float64Array`) | 2 × 117 730 × 8 B ≈ 1.8 MB |
| `n1`, `n2` (`Int32Array`) | 2 × 117 730 × 4 B ≈ 0.9 MB |
| `visited` (`Uint8Array`) | ≈ 115 KB |

---

## 9. Known caveats

These are behaviours of the current implementation, not necessarily bugs — but
they are worth knowing before tuning.

1. **The smoothing sweep is in-place, not double-buffered.** `ApplyRule(grid, …)`
   reads neighbours that may already have been overwritten earlier in the same
   sweep (Gauss–Seidel style). Results therefore depend on iteration order, and
   the effect is slightly stronger than an equivalent Jacobi blur.

2. **The border is only pinned during the noise fill.** Samples on the outer
   ring start at `1`, but the smoothing loop still calls `ApplyRule` on them, so
   the ring drifts toward its interior neighbours. If it ever drops below `0.5`,
   a contour can reach the border and is discarded as an open chain by the
   loop walk.

3. **Ambiguous saddles always split.** Cases 5 and 10 never use the centre value
   as an asymptotic decider, so a genuinely connected diagonal blob is rendered
   as two separate contours.

4. **Loops with ≤ 4 crossings are dropped.** This removes interpolation
   artifacts, but genuinely tiny caves are discarded too.

5. **The local `const grid = new Float32Array(...)` shadows the imported `grid`
   type.** Legal TypeScript (type vs. value namespace), but confusing to read.

---

## 10. Quick tuning cheat-sheet

| Goal | Change |
| --- | --- |
| Bigger, more cavernous caves | raise `featureSize` (e.g. `cell.w * 3`) |
| More, smaller caves | lower `featureSize` toward `cell.w` |
| Smoother / rounder outlines | raise `iterations` (watch for over-smoothing) |
| More jagged, natural rock | lower `iterations` toward `1` |
| Different map, same style | change `seed` |
| Finer contour detail | lower `cell` (costs `rows × cols`) |
| Keep caves away from the world edge | lower `iterations`, or pin the border inside the smoothing loop (currently not done) |
