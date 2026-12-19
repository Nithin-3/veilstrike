# Navigation mesh — `src/algo/navMesh.ts`

How Veilstrike turns closed contours into a graph of convex navigation cells:
carve holes out of a polygon, triangulate with `earcut`, greedily merge
triangles while the union stays convex, then build `navNode`s and link adjacent
cells through shared edges.

The module's single export, `navMesh(node, tree)`, takes an outer boundary
polygon and a nav-cell quadtree. It has no return value; it mutates `tree` by
inserting the generated `navNode`s and links neighbours as each node is inserted.

| Input | Meaning |
| --- | --- |
| `node: gameObj` | Outer boundary polygon to cover. |
| `tree: quad<navNode>` | Nav-mesh quadtree receiving the generated cells. |

The cell type (`src/TypeCls/navNode.ts`) stores the vertex loop, centre,
bounding box, edge hash map, neighbour list and `pointIn`. The quadtree
(`src/algoCls/quadTree.ts`) is `quad<T>`, used for both world objects
(`cam.fixedObj`) and nav cells (`cam.navMesh`).

---

## 1. Pipeline at a glance

```
         §2 holes              §3 triangulate          §4 convex merge         §5 nodes + links
  ┌───────────────────┐   ┌────────────────────┐   ┌────────────────────┐   ┌────────────────────┐
  │ candidates inside │   │ earcut(outer+hole) │   │ shared-edge pair + │   │ navNode(vertex,    │
  │ node → holes      │──▶│ drop 0-area tris   │──▶│ convexity check →  │──▶│ ignoreHash)        │
  │ ignoreHash =      │   │ normalize winding  │   │ greedy fixpoint    │   │ match edge hashes  │
  │ outer+hole edges  │   │                    │   │                    │   │ insert into tree   │
  └───────────────────┘   └────────────────────┘   └────────────────────┘   └────────────────────┘
```

The source polygons must already be present in the object quadtree
(`cam.fixedObj`) with their edge hashes populated before a run.

---

## 2. Hole detection and `ignoreHash`

```ts
const candidates = [...cam.fixedObj.get(node.boundingBox)]
  .filter(o => o !== node && node.pointIn(o.vertex[0]));
const holes = candidates.filter(o =>
  !candidates.some(g => g !== o && g.pointIn(o.vertex[0])));
const ignoreHash = new Set<number>([
  ...node.edgeHash,
  ...candidates.flatMap(o => o.edgeHash),
]);
```

- **Candidates**: every other object in `cam.fixedObj` whose bounding box
  intersects the node's and whose **first vertex** lies inside `node` (ray-cast
  `gameObj.pointIn`).
- **Holes**: only the outermost candidates — a candidate is dropped if any other
  candidate contains its first vertex. This keeps direct children of `node` as
  holes so earcut receives non-overlapping holes.
- **`ignoreHash`**: the union of the outer boundary's edge hashes and **all**
  candidates' edge hashes (including nested ones). These edges are ignored when
  a `navNode` builds its own `edgeHash`, so boundary edges never become
  neighbour-matching portals.

`gameObj.edgeHash` is a quantized undirected edge hash list, and it skips every
5th edge (`if (vert % 5 === 0) continue` in `gameObj.updateEdgeHash`). A world
rectangle whose `edgeHash` is empty contributes no hashes to `ignoreHash`.

---

## 3. Triangulation

```ts
const flat: number[] = [];          // [x0, y0, x1, y1, ...]
for (const v of node.vertex) flat.push(v.x, v.y);
const holeIndices: number[] = [];
for (const hole of holes) {
  holeIndices.push(flat.length / 2); // index of hole's first vertex
  for (const v of hole.vertex) flat.push(v.x, v.y);
}
const points = /* vec2[] rebuilt from flat */;
const indices = earcut(flat, holeIndices, 2);
```

Each triangle `[i0, i1, i2]` is then:

- dropped if its signed doubled area is exactly zero;
- otherwise its winding is normalized so
  `area2 = (b.x − a.x)(c.y − a.y) − (b.y − a.y)(c.x − a.x) > 0`
  (comment: CCW — coordinates are y-down);
- stored as a triangle of indices into `points`.

At this point `polys` is a list of convex triangles covering the polygon minus
its holes, all referencing one shared `points` array.

---

## 4. Greedy convex merge

Triangles are merged aggressively to keep the cell count small. Only the
polygon **indices** matter — two polygons are adjacent if they reference the
same pair of point indices.

```ts
const V = points.length + 1;
const edgeKey = (a, b) => a < b ? a * V + b : b * V + a;  // undirected integer key
```

- `owners: Map<edgeKey, polygonIndex[]>` records which live polygons use each
  edge.
- `tryMerge(i, j)` accepts a merge only if all of these hold:
  1. `A = polys[i]` and `B = polys[j]` share **exactly one** edge;
  2. they traverse it in **opposite directions** (`x → y` in A, `y → x` in B);
  3. both new corners stay convex:

     ```ts
     turn(prevB, y, nextA) >= -1e-9 * scale
     turn(prevA, x, nextB) >= -1e-9 * scale
     ```

  On success the merged loop is
  `y, A[k+2], …, x, B[l+2], …, prevB` (the shared edge is removed), `polys[i]`
  becomes the union, `alive[j] = 0`, and every other edge of `B` is reassigned
  from `j` to `i` in `owners`.
- The driver loops over an initial stack of all polygon indices. For each live
  `i`, it scans `i`'s edges; whenever an edge has exactly two live owners it
  attempts `tryMerge(i, partner)` and, after a success, restarts the scan on the
  now-larger polygon until no further merge succeeds.

This is a greedy, order-dependent fixpoint, not a maximum-cardinality merge. The
convexity test uses a relative epsilon (`1e-9 * scale`), so tiny numerical
non-convexities at the new corners are tolerated.

---

## 5. Building `navNode`s and linking neighbours

```ts
for (let i = 0; i < polys.length; i++) {
  if (!alive[i]) continue;
  const vertex = polys[i].map(idx => points[idx]);
  const nav = new navNode(vertex, ignoreHash);

  for (const obj of tree.get({ v1: nav.boundingBox.v1.add(-1), v2: nav.boundingBox.v2.add(1) }))
    nav.insertNeighbour(obj);
  tree.inset(nav, nav.boundingBox);
}
```

### `navNode` internals

- `center`: mean of the polygon's vertices.
- `boundingBox`: min/max of vertices.
- `edgeHash: Map<number, [vec2, vec2]>`: for every polygon edge not in
  `ignoreHash`, key = `hash(quantize(ax), quantize(ay), quantize(bx),
  quantize(by))` with endpoints ordered by quantized `(x, y)`, value = the
  original `vec2` pair. `QUANT = 1e4` gives ~1e-4 world-unit tolerance.
- `neig`: `{ node, dist, edge }[]`. `dist` is the centre-to-centre vector
  (`other.center − this.center`). `edge` is the shared portal edge oriented for
  the traversal direction by `orientEdge`.
- `pointIn`: even-odd ray cast over the cell's vertex loop.

### `insertNeighbour(other)`

1. Iterate `this.edgeHash` keys and look for one present in `other.edgeHash`.
2. On the first shared hash:
   - push `{ node: other, dist: other.center − this.center, edge: oriented }` to
     `this.neig`;
   - push the mirror entry to `other.neig`;
   - delete the hash from **both** edge maps (an edge can only form one link);
   - return `true`.
3. Return `false` if nothing matches.

`orientEdge(edge, dir)` orders the two endpoints so the portal is consistently
left/right relative to `dir` using `dir.cross(v0)` vs `dir.cross(v1)` around the
edge midpoint (y-down: cross < 0 = left). This makes portal orientation
consistent in both traversal directions.

The `tree.get` query inflates the new cell's bounding box by 1 world unit on
each side so existing cells sharing only an edge are still returned before all
cells are inserted sequentially. `insertNeighbour` links at most one edge per
candidate per call.

---

## 6. Resulting graph

After the pass, `tree` holds every live merged polygon as a `navNode`, spatially
indexed by its bounding box, with neighbour links stored symmetrically on the
nodes:

- Each node's `neig` entry carries the neighbour, a centre-to-centre distance
  vector, and an oriented portal edge (the shared boundary segment).
- Edge hashes consumed by a match are removed from both cells, so `edgeHash`
  only retains unmatched boundary edges.
- Cells are convex polygons; shared edges are the only connection between cells.

---

## 7. Complexity (rough)

Let `n` = vertices of `node` + holes, `k` = candidates, `T` = triangles from
earcut, `P` = polys, `E` = edges.

| Step | Cost |
| --- | --- |
| Candidate / hole scan | `O(k)` `pointIn` calls, each `O(vertices)` |
| Earcut | O(n log n) typical, via linked-list ear clipping |
| Winding/area pass | O(T) |
| Build `owners` | O(T) (3 edges per triangle) |
| Greedy merge | Repeated edge scans per merge; worst case O(P · E) but `P` shrinks by one each merge |
| `navNode` creation + linking | O(merged cells × avg vertices + quadtree overlap queries) |

Memory: triangulation stores `flat`, `points`, `polys`, `owners` temporarily;
permanent memory is the `navNode`s inside `tree` (vertices, edge maps, `neig`
links).

---

## 8. Known caveats

1. **Hole detection uses only `vertex[0]`.** A polygon that overlaps `node` but
   has its first vertex outside it is not treated as a hole; conversely a vertex
   lying exactly on the boundary counts as inside/outside by ray-cast tie rules.
2. **Only one nesting level is handled.** If A contains B contains C,
   `candidates` holds A and B, `holes` keeps only A (B is inside A, C is inside
   B). C's edge hashes are still in `ignoreHash`, but C is not a hole of its
   own.
3. **`ignoreHash` suppresses boundary portals.** Edges of `node` and all
   candidates are excluded from `navNode.edgeHash`, so cells from separate runs
   never link across a shared boundary edge via edge hashes. Also
   `gameObj.edgeHash` skips every 5th edge, so that subset of boundary edges is
   not ignored unless another mechanism covers it.
4. **Merge is greedy and order-dependent.** The final cell count depends on
   `polys` order / stack traversal, and non-manifold edges (more than 2 owners)
   are skipped entirely.
5. **Convexity tolerance is relative.** `1e-9 * |ab| * |bc|` allows very
   slightly non-convex corners at extreme scales.
6. **Quantized edge hashing.** Shared-edge matching requires both endpoints to
   quantize to the same integers; coordinates more than ~1e-4 apart (or near a
   rounding boundary) won't match. The hash function returns a float in `0…1`
   (FNV-style mix), not an integer.
7. **`insertNeighbour` links at most one edge per candidate per call.** It
   returns after the first matching hash; if two convex cells ever share two
   separate edges, only one link is created (the other hash remains in both
   maps).
8. **Hole discovery reads `cam.fixedObj` directly** while cells are inserted
   into the passed `tree`, so it assumes `cam.fixedObj` holds the authoritative
   source polygons.
