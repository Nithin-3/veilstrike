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
        §2 noise            §3 smoothing            §4 marching squares        §5 chains
  ┌──────────────────┐   ┌──────────────────┐   ┌──────────────────────┐   ┌─────────────────┐
  │ 225 × 225 lattice│   │ 4 × weighted 3×3 │   │ 224 × 224 cells      │   │ open/closed     │
  │ simplex, 0..1    │──▶│ average, border  │──▶│ 16 cases, threshold  │──▶│ loops of        │
  │ Float32Array     │   │ pinned to 1      │   │ 0.5, lerped edges    │   │ vertex keys     │
  └──────────────────┘   └──────────────────┘   └──────────────────────┘   └────────┬────────┘
```

---

## 2. Tunables

| Parameter | Default | Effect |
| --- | --- | --- |
| `cell` | — | World-unit spacing of the sampling lattice. Smaller = finer contours, more memory/time. |
| `box` | — | Region to fill. Contours are generated for this rectangle only. |
| `seed` | `0` | Passed straight to `makeNoise2D`. Same seed ⇒ identical map. |
| `iterations` | `2` | Number of smoothing passes. `0` = raw noise (very blobby/spiky), `4` (used in game) = rounded caves. |
| `featureSize` | `max(cell.w, cell.h) * 1.6` | World-unit size of one noise feature. Larger = wider, smoother caves; smaller = busier. |

With the current world (`-6100…5100` = 11 200 × 11 200) and `cell = 50`:

```
cols = ceil(11200 / 50) + 1 = 225
rows = ceil(11200 / 50) + 1 = 225
lattice points = 225 × 225 = 50 625
marching cells = 224 × 224 = 50 176
featureSize    = 50 × 1.6 = 80 → frequency = 1/80 = 0.0125
noise span     = 11 200 × 0.0125 = 140 noise units across the world
```

Note the field has **one sample per lattice point (corner), not per cell**, so the
loop bounds are `rows`/`cols`, and marching squares then walks `rows-1` × `cols-1`
cells over those samples.

---

## 3. Stage 1 — Simplex noise (`open-simplex-noise`)

```ts
const noise2D = makeNoise2D(seed);
grid[row * cols + col] = (noise2D((box.v1.x + col * cell.w) * frequency, y * frequency) + 1) / 2;
```

- `makeNoise2D(seed)` returns a pure deterministic function — **no RNG is used
  anywhere in geometry**, so a given seed always regenerates the same map.
- Noise is sampled in **world space multiplied by `frequency`**, so a "feature"
  is a fixed number of world units regardless of `cell` resolution.
- Raw output is roughly `-1…1`; the `(n + 1) / 2` mapping normalises it to
  **`0…1`**, which is the domain the smoothing and the `0.5` threshold expect.
- Storage is a single flat `Float32Array` of `rows * cols`, indexed
  `i = row * cols + col`. No key/string caching is needed because every lattice
  point is sampled exactly once.

---

## 4. Stage 2 — Smoothing (continuous cellular automaton)

```ts
function ApplyRule(src, row, col): number   // weighted 3×3 average
```

Kernel (centre 4, diagonals 2, orthogonals 1 — total weight 16 in the interior):

```
     1  2  1
     2  4  2        ÷ 16
     1  2  1
```

Repeated `iterations` times (4 in the game). Border cells are **pinned to `1`**
on every pass:

```ts
grid[row * cols + col] = border ? 1 : ApplyRule(grid, row, col);
```

Because `1 > 0.5`, a high ring is forced around the whole map. The contour
therefore always closes just inside the world edge instead of running off as an
open chain — this is what the commit *"fix: set border as 1 never have open
chain"* was about. Out-of-bounds neighbours are skipped and the weights are
renormalised by the accumulated `weight`, so edges/corners stay in `0…1`.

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
features, and merges nearby blobs, which is why 4 passes turn the raw simplex
field into rounded cave outlines.

---

## 5. Stage 3 — Marching squares

For every cell the four corner heights are read from the flat field and
thresholded at **`0.5`**:

```ts
const dot1 = h1 > 0.5 ? 1 : 0;   // p1 = top-left
const dot2 = h2 > 0.5 ? 1 : 0;   // p2 = top-right
const dot3 = h3 > 0.5 ? 1 : 0;   // p3 = bottom-right
const dot4 = h4 > 0.5 ? 1 : 0;   // p4 = bottom-left

const ind = (dot4 << 3) | (dot3 << 2) | (dot2 << 1) | dot1;   // 0..15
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

### Edge interpolation and why it must be canonical

```ts
const lerpEdge: edgePoint = (start, end, hStart, hEnd) => {
  if (start.x > end.x || (start.x === end.x && start.y > end.y)) {
    [start, end] = [end, start];
    [hStart, hEnd] = [hEnd, hStart];
  }
  return vectorLerp(start, end, hEnd / (hStart + hEnd));
};
```

Two neighbouring cells share an edge, and each one computes its own crossing
point on that edge. For stage 4 to stitch them together, both computations must
produce **bit-identical** numbers (they become string keys). The canonical
swap — always order the two endpoints by `x`, then by `y` — guarantees both
cells lerp with the same `start`, `end` and `t`, so the floating-point result is
identical.

---

## 6. Stage 4 — Stitching segments into closed loops

Module-level state, wiped at the top of every `cave()` call by `resetChains()`:

```ts
const open   = new Set<string[]>();                            // chains with free ends
const closed: string[][] = [];                                 // finished loops
const pos    = new Map<string, { x: number; y: number }>();    // key → real coordinates
const ends   = new Map<string, string[]>();                    // endpoint key → chain ending there
```

`addEdge(a, b)` interns both endpoints as `` `${x}#${y}` `` and then has exactly
four outcomes:

```
ca = ends.get(ka)      chain whose end is a
cb = ends.get(kb)      chain whose end is b

ca && ca === cb   →  loop closed: dropEnds, open.delete, closed.push
ca && cb          →  join two chains: reverse as needed so a/b are tails,
                      joined = ca.concat(cb.reverse())
ca only           →  extend chain ca with b
cb only           →  extend chain cb with a
neither           →  start a new 2-vertex chain [ka, kb]
```

`linkEnds` / `dropEnds` keep the `ends` map in sync with the chain tails. The
net cost is linear in the number of segments because every lookup is O(1) — that
is why the whole 50 k-cell field traces in one pass.

Finally:

```ts
const toPoints = (chains) =>
  chains.filter(chain => chain.length > 4)      // drop 1–4 vertex artifacts
        .map(chain => chain.map(k => pos.get(k)!))  // keys → vec2
        .map(p => new vec2(p.x, p.y));
```

Chains that never closed stay in `open` and are discarded; only `closed` is
returned.

---

## 7. Output and downstream use

`cave()` returns `{ closed: vec2[][] }` — world-space polygons with no
holes and no guaranteed winding. In `src/main.ts`:

```ts
for (const poly of polys) {
  const color = ((Math.random() * 0x1000000) << 8) | 0xff;  // colour only, not geometry
  const obj = new gameObj(poly, color);
  cam.fixedObj.inset(obj, obj.boundingBox);
}
```

- `gameObj` triangulates the polygon with **earcut** (`_triangle`) and caches its
  signed area and bounding box.
- The object is inserted into the static `cam.fixedObj` quadtree, so the camera
  only draws caves whose bounding box intersects the view.
- Rendering draws one 1×1 colour texture per object, so a polygon's fill is a
  single `drawArrays(TRIANGLES, …)` call.

---

## 8. Complexity

| Step | Cost |
| --- | --- |
| Noise sampling | `rows × cols` = 50 625 calls |
| Smoothing | `iterations × rows × cols` = 4 × 50 625 ≈ 202 k evaluations (≤ 9 MACs each) |
| Marching squares | `(rows-1) × (cols-1)` = 50 176 cell dispatches |
| Chain stitching | O(1) per segment, O(n) total |

Memory: one `Float32Array` of 50 625 floats (~200 KB), plus the maps/sets
holding one string key per contour vertex.

---

## 9. Known caveats

These are behaviours of the current implementation, not necessarily bugs — but
they are worth knowing before tuning.

1. **The smoothing sweep is in-place, not double-buffered.** The comment says
   "read `grid`, write `next`, then swap", but no `next` buffer exists:
   `ApplyRule(grid, …)` reads neighbours that may already have been overwritten
   earlier in the same sweep (Gauss–Seidel style). Results therefore depend on
   iteration order, and the effect is slightly stronger than an equivalent
   Jacobi blur.

2. **The crossing point is not the `0.5` crossing.** Cells are classified with
   `h > 0.5`, but the vertex is placed at `t = hEnd / (hStart + hEnd)` — the
   zero-crossing of the line through the two heights. For a true `0.5` contour it
   should be `t = (0.5 − hStart) / (hEnd − hStart)`. Example: `h = 0.2 → 0.8`
   places the vertex at `t = 0.8` instead of `t = 0.5`. Topology is unaffected
   (the vertex still lies on the correct cell edge, so loops still close); only
   its position along the edge is biased toward the brighter corner.

3. **Ambiguous saddles always split.** Cases 5 and 10 never use the centre value
   as an asymptotic decider, so a genuinely connected diagonal blob is rendered
   as two separate contours.

4. **`toPoints` drops loops with ≤ 4 vertices.** This removes interpolation
   artifacts, but genuinely tiny caves are discarded too.

5. **`cave()` is not re-entrant.** The chain state (`open`, `closed`, `pos`,
   `ends`) is module-level; a second call resets it. Calling `cave()`
   concurrently, or while a previous result is still being read, would corrupt
   both.

6. **The local `let grid = new Float32Array(...)` shadows the imported `grid`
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
| Keep caves away from the world edge | the border ring pinned to `1` already does this |
