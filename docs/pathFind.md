# Pathfinding — `src/algo/pathFind.ts`

Pathfinding turns a start point and a stop point into a short, natural-looking
route across the navigation cells. It works in two stages:

1. **Bidirectional A\*** finds a chain of navigation cells to walk through.
2. **Funnel** turns that chain into a shortest path that hugs corners instead of
   zig-zagging through cell centres.

---

## 1. Finding the start and stop cells

`findNode(p)` asks the nav-mesh quadtree for cells near `p` and checks
`node.pointIn(p)` until it finds the cell that contains the point.

- If either point is not inside any cell, there is no path (`undefined`).
- If both points are in the same cell, the path is simply `[start, stop]`.

---

## 2. Moving between cells

The nav graph is undirected:

- Each `navNode` has `neig`, a list of linked neighbours.
- Each link stores:
  - `node`: the neighbour cell,
  - `dist`: the vector from this cell's centre to the neighbour's centre,
  - `edge`: the shared portal edge, already ordered left/right for the traversal
    direction.

The step cost between two cells is the centre-to-centre distance
(`dist.length()`). On top of that, the search adds a heuristic distance toward
the other frontier through `calcCost`:

```ts
calcCost(u, v, prev) = prev + u.center.sub(v.center).length()
```

- `prev` already contains the accumulated cost plus the step to the neighbour.
- `v` is the node at the top of the opposite heap (`bTop.value` in the forward
  search, `fTop.value` in the backward search), which acts as the current
  target estimate.
- So `f = g + h`, where the heuristic `h` is the distance from `u` to the other
  side's top node. This makes it an A\*-style search rather than plain
  Dijkstra.

---

## 3. Bidirectional A*

Two searches run at the same time:

- **Forward** from the start cell, using `fDist`, `fPrev`, and `fHeap`.
- **Backward** from the stop cell, using `bDist`, `bNext`, and `bHeap`.

Each side keeps the best known cost to every cell it has reached, plus a parent
map used later to rebuild the route.

### Min-heap

`MinHeap` is a binary heap of `{ value, cost }` entries with:

- a `Map` from item to its heap index,
- `set(value, cost)` for insert or decrease-key,
- `peek()` and `pop()`,
- `siftUp` / `siftDown` to keep the smallest cost on top.

Because of the index map, lowering a cell's cost updates it in place instead of
adding a duplicate entry.

### Main loop

While both heaps are non-empty:

1. Look at the cheapest cost on each side (`fTop`, `bTop`).
2. If `fTop.cost + bTop.cost >= best`, no better route can exist, so stop.
3. Expand the side with the smaller top cost.

When expanding a cell `u`:

- If the other search already reached `u`, the two paths meet: update `best`
  and `meet`.
- For every neighbour `v`, compute the new cost:

  ```ts
  nextCost = calcCost(u, otherTop.value, cost + link.dist.length())
  // calcCost(a, b, prev) = prev + a.center.sub(b.center).length()
  ```

  In the forward search the heuristic target is `bTop.value`; in the backward
  search it is `fTop.value`.
- If `nextCost` improves what we had for `v`, store it, record the parent
  (`fPrev` or `bNext`), push `v` into the heap, and check again whether the
  other side already knows a cost for `v` (another possible meeting point).

### Rebuilding the cell route

Starting from `meet`:

1. Walk `fPrev` back to the start and reverse that part.
2. Walk `bNext` forward to the stop and append it.

This gives the list of cells from start to stop.

---

## 4. Turning the cell route into portals

For every consecutive pair `from → to` in the route:

- Find the matching entry in `from.neig`.
- Take its stored `edge` (the shared boundary between the two cells).

If any pair has no link, the path fails (`undefined`). The result is a list of
portal edges `[left, right]` that the path must pass through.

---

## 5. Funnel (string pulling)

The funnel algorithm tightens the portal chain into the shortest path inside the
corridor.

### Orientation helper

```ts
area(a, b, c) = (b.x - a.x) * (a.y - c.y) - (b.y - a.y) * (a.x - c.x)
```

This is a signed cross product written for y-up math even though world
coordinates are y-down. Positive means `c` is to the left of the ray `a → b`.

### How the funnel works

- `apex` is the latest confirmed corner of the path (starts at `start`).
- `leftIdx` and `rightIdx` are indices of the current left and right portal
  edges forming the tunnel ahead of the apex. `-1` means not set yet.
- A virtual zero-width portal `[stop, stop]` is appended to the list so the
  stop point closes the funnel.

For each portal `i`:

1. **Right side**: if the new right point is inside the current right bound
   (`area(apex, rightRight, newRight) >= 0`):
   - If it is still inside the left bound, move the right bound to `i`.
   - Otherwise the left bound blocks it: the left point becomes a corner. Push
     it to `path`, move `apex` there, reset both bounds, and jump back to that
     portal index to continue from the new apex.
2. **Left side**: the mirror check. If the new left point is inside the left
   bound (`area(apex, leftLeft, newLeft) <= 0`):
   - If still inside the right bound, move the left bound to `i`.
   - Otherwise the right point becomes a corner: push it, move `apex` there,
     reset bounds, and restart from that portal index.

At the end, the stop point is appended if it is not already the last path
point. The result `path` is the final list of corners from start to stop.

If there are no portals (same cell), the path is simply `[start, stop]`.

---

## 6. Result

- Returns `vec2[]` from start to stop when a path is found.
- Returns `[start, stop]` when start and stop are in the same cell.
- Returns `undefined` when no cell contains a point, no meeting cell is found,
  or a route link is missing.
- The returned path is a corner list; drawing straight segments between its
  points gives the smoothed route.

---

## 7. Things to be aware of

- **Cost helper (A\* heuristic).** `calcCost(u, v, prev)` adds the distance
  from `u` to the supplied `v`. The search passes the other frontier's top node
  (`bTop.value` forward, `fTop.value` backward) as that target, while the
  neighbour step cost is already included in `prev` (`cost + dist.length()`).
  This acts as a dynamic heuristic steering toward the other search, but it is
  not admissible or consistent: the heuristic target can change every step, it
  is measured from `u` rather than the neighbour, and the step cost and heuristic
  are summed together. So the search is greedy A\*-style and not guaranteed to
  return the optimal route like plain Dijkstra would.
- **Funnel portals are assumed pre-oriented.** It relies on `neig.edge` being
  ordered left/right for the direction of travel; swapping endpoints would break
  the left/right checks.
- **Route lookup is linear per step.** Each pair in the route scans
  `from.neig` to find the portal edge.
- **Funnel mutates its portal array.** It appends `[stop, stop]` directly to the
  array it was given; callers should not reuse that array afterward.
