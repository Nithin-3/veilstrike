# Navigation mesh — `src/algo/navMesh.ts`

`navMesh(node, tree)` turns an outline polygon into a set of convex navigation
cells and links cells that touch each other.

It takes two inputs:

| Input | What it means |
| --- | --- |
| `node` | The outer polygon to cover. |
| `tree` | The quadtree where the finished cells are stored. |

It returns nothing. It adds cells to `tree` and links them as it goes.

The cells are `navNode` objects. Each one stores its corners, centre, bounding
box, edge hashes, and a list of neighbours.

---

## 1. Steps at a glance

```
find holes → triangulate → merge triangles → make cells and link neighbours
```

---

## 2. Find holes

Some polygons may sit completely inside `node`. Those become holes that must be
cut out of the outer polygon.

- **Candidates**: other objects in `cam.fixedObj` that overlap `node` and whose
  first vertex is inside `node`.
- **Holes**: only the outermost candidates. If candidate B is inside candidate
  A, B is ignored as a hole because A already covers it.
- **`ignoreHash`**: a set of edge hashes from `node` and all candidates. Edges
  in this set are not allowed to become links between navigation cells. This
  keeps boundary edges out of the neighbour matching.

---

## 3. Triangulate the shape

The outer polygon plus its holes are flattened into one list of points, and
earcut splits that shape into triangles:

```ts
const indices = earcut(flat, holeIndices, 2);
```

Each triangle then gets cleaned up:

- Flat triangles (zero area) are thrown away.
- Triangles are flipped if needed so their signed area is positive.

Now the whole shape is a list of convex triangles that all reference the same
shared point list.

---

## 4. Merge triangles into bigger convex cells

Many triangles can be joined into one larger convex polygon. That keeps the cell
count small.

Two polygons can merge when:

1. They share exactly one edge.
2. They walk that shared edge in opposite directions.
3. After removing the shared edge, both new corners are still convex (not
   bending inward).

If that passes, the two polygons become one. The `owners` map tracks which
polygons use each edge, and the merged polygon inherits all of the second
polygon's other edges.

This is repeated greedily: scan the edges of a polygon, merge with a valid
neighbour, and rescan until no more merges are possible. The result depends on
the order polygons are visited, and it is not guaranteed to be the fewest
possible cells.

---

## 5. Build cells and link neighbours

Each remaining merged polygon becomes a `navNode`:

- `center`: average of its corners.
- `boundingBox`: smallest rectangle containing it.
- `edgeHash`: a map from edge hash to the edge endpoints, for every edge not in
  `ignoreHash`.
- `neig`: list of connected neighbour cells.
- `pointIn(p)`: tests whether a point is inside the cell.

### How edges are hashed

Each edge's two endpoints are rounded (`QUANT = 1e4`) and ordered, then hashed.
Two cells that share the same geometric edge produce the same hash.

### Linking

The cell looks in `tree` for existing cells whose bounding box overlaps its own
(expanded by 1 unit to catch cells that only touch at the border).

For each overlapping cell:

1. Look for a shared edge hash.
2. If one is found, add each cell to the other's `neig` list.
3. Store the centre-to-centre vector and the shared edge as the portal.
4. Remove that hash from both cells so the edge cannot be linked twice.

The portal edge is flipped if needed so it always faces the same way relative
to the direction of travel.

Finally the cell is inserted into `tree`.

---

## 6. What the finished graph looks like

- Every cell is a convex polygon.
- Cells are connected only through shared edges.
- Each neighbour entry contains the other cell, the distance vector between
  centres, and the shared portal edge.
- Edges used by a link are removed from `edgeHash`. Edges that are boundaries
  (outer edge or hole edge) were ignored from the start.

---

## 7. Things to be aware of

- **Holes are found using only the first vertex.** A polygon whose first vertex
  is outside `node` will not be detected as a hole.
- **Only one level of nesting is handled.** A hole inside a hole is not cut out
  separately.
- **Boundary edges never become links.** Because of `ignoreHash`, cells from
  separate runs cannot link through an outer or hole boundary. Also,
  `gameObj.edgeHash` skips every 5th edge.
- **Merging is greedy.** Different scan order can produce different cell
  layouts.
- **Edge matching uses rounded coordinates.** Edges further apart than about
  `1e-4` world units will not match.
- **One link per candidate.** `insertNeighbour` stops after the first shared
  edge found with a candidate.
- **Triangulation and hole search read `cam.fixedObj`** for the source
  polygons, while finished cells go into the `tree` argument.
