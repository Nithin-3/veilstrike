import { makeNoise2D } from "open-simplex-noise";
import { grid, BB } from "../Types/type";
import { vec2 } from "../TypeCls/vec2";

const open = new Set<string[]>();  // chains that still have free ends
const closed: string[][] = [];     // finished loops
const pos = new Map<string, { x: number; y: number }>(); // key -> real coordinates
const ends = new Map<string, string[]>(); // endpoint key -> the chain ending there

// Register both ends of `chain` so a later edge finds it in O(1).
const linkEnds = (chain: string[]): void => {
	ends.set(chain[0], chain);
	ends.set(chain[chain.length - 1], chain);
};

// Forget the ends of `chain` (only where the map still points at this chain).
const dropEnds = (chain: string[]): void => {
	const first = chain[0];
	const last = chain[chain.length - 1];
	if (ends.get(first) === chain) ends.delete(first);
	if (ends.get(last) === chain) ends.delete(last);
};

const addEdge = (a: { x: number; y: number }, b: { x: number; y: number }) => {
	const ka = `${a.x}#${a.y}`;
	const kb = `${b.x}#${b.y}`;
	pos.set(ka, a);
	pos.set(kb, b);

	const ca = ends.get(ka);                   // chain with a at one end
	const cb = ends.get(kb);                   // chain with b at one end

	if (ca && ca === cb) {                     // both ends of one chain -> loop closed
		dropEnds(ca);
		open.delete(ca);
		closed.push(ca);
		return;
	}

	if (ca && cb) {                            // join two chains across a -> b
		dropEnds(ca);
		dropEnds(cb);
		open.delete(ca);
		open.delete(cb);
		if (ca[ca.length - 1] !== ka) ca.reverse();
		if (cb[cb.length - 1] !== kb) cb.reverse();
		const joined = ca.concat(cb.reverse());
		linkEnds(joined);
		open.add(joined);
		return;
	}

	if (ca) {                                  // extend the chain that ends at a
		dropEnds(ca);
		if (ca[ca.length - 1] !== ka) ca.reverse();
		ca.push(kb);
		linkEnds(ca);
		return;
	}

	if (cb) {                                  // extend the chain that ends at b
		dropEnds(cb);
		if (cb[cb.length - 1] !== kb) cb.reverse();
		cb.push(ka);
		linkEnds(cb);
		return;
	}

	const chain = [ka, kb];                    // brand new chain
	linkEnds(chain);
	open.add(chain);
};

type point = { x: number; y: number };

/** Returns the world-space point where a cell edge crosses the contour. */
type edgePoint = (start: point, end: point, hStart: number, hEnd: number) => point;

const resetChains = (): void => {
	open.clear();
	closed.length = 0;
	pos.clear();
	ends.clear();
};

const toPoints = (chains: string[][]): vec2[][] =>
	chains.filter(chain => chain.length > 4).map((chain) => chain.map((k) => {
		const p = pos.get(k)!;
		return new vec2(p.x, p.y);
	}));


/** Emit the contour segment(s) for one cell of the scalar field. */
const marchCell = (p1: point, p2: point, p3: point, p4: point, h1: number, h2: number, h3: number, h4: number, edgePoint: edgePoint,): void => {
	const dot1 = h1 > 0.5 ? 1 : 0;
	const dot2 = h2 > 0.5 ? 1 : 0;
	const dot3 = h3 > 0.5 ? 1 : 0;
	const dot4 = h4 > 0.5 ? 1 : 0;

	const ind = (dot4 << 3) | (dot3 << 2) | (dot2 << 1) | dot1;

	switch (ind) {
		case 0: break;

		case 1:  // p1
			addEdge(edgePoint(p1, p2, h1, h2), edgePoint(p1, p4, h1, h4));
			break;
		case 2:  // p2
			addEdge(edgePoint(p2, p3, h2, h3), edgePoint(p2, p1, h2, h1));
			break;
		case 3:  // p1, p2
			addEdge(edgePoint(p2, p3, h2, h3), edgePoint(p1, p4, h1, h4));
			break;
		case 4:  // p3
			addEdge(edgePoint(p3, p4, h3, h4), edgePoint(p3, p2, h3, h2));
			break;
		case 5:  // p1, p3 (ambiguous)
			addEdge(edgePoint(p1, p2, h1, h2), edgePoint(p1, p4, h1, h4));
			addEdge(edgePoint(p3, p4, h3, h4), edgePoint(p3, p2, h3, h2));
			break;
		case 6:  // p2, p3
			addEdge(edgePoint(p3, p4, h3, h4), edgePoint(p2, p1, h2, h1));
			break;
		case 7:  // p1, p2, p3
			addEdge(edgePoint(p4, p3, h4, h3), edgePoint(p4, p1, h4, h1));
			break;
		case 8:  // p4
			addEdge(edgePoint(p4, p1, h4, h1), edgePoint(p4, p3, h4, h3));
			break;
		case 9:  // p1, p4
			addEdge(edgePoint(p1, p2, h1, h2), edgePoint(p4, p3, h4, h3));
			break;
		case 10: // p2, p4 (ambiguous)
			addEdge(edgePoint(p2, p3, h2, h3), edgePoint(p2, p1, h2, h1));
			addEdge(edgePoint(p4, p1, h4, h1), edgePoint(p4, p3, h4, h3));
			break;
		case 11: // p1, p2, p4
			addEdge(edgePoint(p3, p2, h3, h2), edgePoint(p3, p4, h3, h4));
			break;
		case 12: // p3, p4
			addEdge(edgePoint(p4, p1, h4, h1), edgePoint(p3, p2, h3, h2));
			break;
		case 13: // p1, p3, p4
			addEdge(edgePoint(p2, p1, h2, h1), edgePoint(p2, p3, h2, h3));
			break;
		case 14: // p2, p3, p4
			addEdge(edgePoint(p1, p4, h1, h4), edgePoint(p1, p2, h1, h2));
			break;
		case 15: break;
	}
};

/**
 * Trace noise contours over `box`.
 * @param featureSize World-unit size of one noise feature; larger values give smoother caves.
 */
export const cave = (cell: grid, box: BB, seed = 0, iterations = 2, featureSize = Math.max(cell.w, cell.h) * 1.6) => {
	resetChains();

	const frequency = 1 / featureSize;
	const noise2D = makeNoise2D(seed);
	const vectorLerp = (start: point, end: point, t: number) => ({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t, });
	// Canonical orientation: both cells sharing an edge interpolate in the same
	// order, so they produce bit-identical crossing points and chains join.
	const lerpEdge: edgePoint = (start, end, hStart, hEnd) => {
		if (start.x > end.x || (start.x === end.x && start.y > end.y)) {
			[start, end] = [end, start];
			[hStart, hEnd] = [hEnd, hStart];
		}
		return vectorLerp(start, end, hEnd / (hStart + hEnd));
	};

	// Number of lattice points (corners), not cells.
	const cols = Math.ceil((box.v2.x - box.v1.x) / cell.w) + 1;
	const rows = Math.ceil((box.v2.y - box.v1.y) / cell.h) + 1;

	// --- Cave grid: continuous 0..1 field, flat and indexed [row * cols + col] ---
	// Noise is sampled exactly once per lattice point; no key cache is needed.
	let grid = new Float32Array(rows * cols);
	for (let row = 0; row < rows; row++) {
		const y = box.v1.y + row * cell.h;
		for (let col = 0; col < cols; col++) {
			grid[row * cols + col] = (noise2D((box.v1.x + col * cell.w) * frequency, y * frequency) + 1) / 2;
		}
	}

	// Continuous rule: weighted 3x3 average (center 4, diagonals 2, edges 1).
	// Values stay in 0..1; if all nine values are above 0.5 the result is above
	// 0.5, and if all are below 0.5 the result is below 0.5.
	function ApplyRule(src: Float32Array, row: number, col: number): number {
		let sum = 0;
		let weight = 0;

		for (let y = -1; y <= 1; y++) {
			for (let x = -1; x <= 1; x++) {
				const r = row + y;
				const c = col + x;
				if (r < 0 || r >= rows || c < 0 || c >= cols) continue;

				const k = x === 0 && y === 0 ? 4 : x !== 0 && y !== 0 ? 2 : 1;
				sum += k * src[r * cols + c];
				weight += k;
			}
		}

		return sum / weight;
	}


	// Smoothing passes: read `grid`, write `next`, then swap. The border ring is
	// pinned to 0.51 in every pass so contours close just inside the world edge
	// instead of escaping as open chains. 0.51 is above the 0.5 cutoff but still
	// near mid-gray, so border dots don't turn white.
	const passes = Math.max(1, iterations);
	let next = new Float32Array(grid.length);
	for (let i = 0; i < passes; i++) {
		for (let row = 0; row < rows; row++) {
			const borderRow = row === 0 || row === rows - 1;
			for (let col = 0; col < cols; col++) {
				const border = borderRow || col === 0 || col === cols - 1;
				next[row * cols + col] = border ? 0.51 : ApplyRule(grid, row, col);
			}
		}
		[grid, next] = [next, grid];
	}

	// marching square: read heights straight from the flat field.
	for (let row = 0; row < rows - 1; row++) {
		const y0 = box.v1.y + row * cell.h;
		const y1 = box.v1.y + (row + 1) * cell.h;
		for (let col = 0; col < cols - 1; col++) {
			const x0 = box.v1.x + col * cell.w;
			const x1 = box.v1.x + (col + 1) * cell.w;
			const i = row * cols + col;
			const h1 = grid[i];                // top-left
			const h2 = grid[i + 1];            // top-right
			const h3 = grid[i + cols + 1];     // bottom-right
			const h4 = grid[i + cols];         // bottom-left

			marchCell({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, h1, h2, h3, h4, lerpEdge);
		}
	}

	// Flatten to [x, y, h, ...] for the GPU, straight from the field.
	const gridDots = new Float32Array(rows * cols * 3);
	for (let row = 0; row < rows; row++) {
		const y = box.v1.y + row * cell.h;
		for (let col = 0; col < cols; col++) {
			const i = row * cols + col;
			const o = i * 3;
			gridDots[o] = box.v1.x + col * cell.w;
			gridDots[o + 1] = y;
			gridDots[o + 2] = grid[i];
		}
	}

	return { closed: toPoints(closed), open: toPoints([...open]), gridDots };
};
