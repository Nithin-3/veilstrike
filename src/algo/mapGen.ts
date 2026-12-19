import { makeNoise2D } from "open-simplex-noise";
import { grid, BB } from "../Types/type";
import { vec2 } from "../TypeCls/vec2";

/**
 * Trace noise contours over `box`.
 * @param featureSize World-unit size of one noise feature; larger values give smoother caves.
 */
export const cave = (cell: grid, box: BB, seed = 0, iterations = 2, featureSize = Math.max(cell.w, cell.h) * 1.6) => {
	const frequency = 1 / featureSize;
	const noise2D = makeNoise2D(seed);

	// Number of lattice points (corners), not cells.
	const cols = Math.ceil((box.v2.x - box.v1.x) / cell.w) + 1;
	const rows = Math.ceil((box.v2.y - box.v1.y) / cell.h) + 1;

	// --- Cave grid: continuous 0..1 field, flat and indexed [row * cols + col] ---
	const grid = new Float32Array(rows * cols);
	for (let row = 0; row < rows; row++) {
		const y = box.v1.y + row * cell.h;
		for (let col = 0; col < cols; col++) {
			grid[row * cols + col] = (row == 0 || col == 0 || row == rows - 1 || col == cols - 1) ? 1 : (noise2D((box.v1.x + col * cell.w) * frequency, y * frequency) + 1) / 2;
		}
	}

	// Continuous rule: weighted 3x3 average.
	// Values stay in 0..1; if all nine values are above 0.5 the result is above
	// 0.5, and if all are below 0.5 the result is below 0.5.
	function ApplyRule(src: Float32Array, row: number, col: number): number {
		const o = row * cols + col;
		const up = row > 0 ? o - cols : -1;
		const down = row < rows - 1 ? o + cols : -1;
		const left = col > 0 ? o - 1 : -1;
		const right = col < cols - 1 ? o + 1 : -1;

		/*
		 * kernal
		 * 0.5 | 2 | 0.5
		 * -------------
		 *  2  | 6 |  2
		 * -------------
		 * 0.5 | 2 |  0.5
		 */
		let sum = 6 * src[o];
		let weight = 6;

		if (up >= 0) {
			sum += 2 * src[up];
			weight += 2;
			if (left >= 0) { sum += 0.5 * src[up - 1]; weight += 0.5; }
			if (right >= 0) { sum += 0.5 * src[up + 1]; weight += 0.5; }
		}
		if (down >= 0) {
			sum += 2 * src[down];
			weight += 2;
			if (left >= 0) { sum += 0.5 * src[down - 1]; weight += 0.5; }
			if (right >= 0) { sum += 0.5 * src[down + 1]; weight += 0.5; }
		}
		if (left >= 0) { sum += 2 * src[left]; weight += 2; }
		if (right >= 0) { sum += 2 * src[right]; weight += 2; }

		return sum / weight;
	}

	// Smoothing passes: read `grid`, write `next`, then swap. The border ring is
	// pinned to 0.51 in every pass so contours close just inside the world edge
	// instead of escaping as open chains. 1 is above the 0.5 cutoff but still
	for (let i = 0; i < iterations; i++) {
		for (let row = 0; row < rows; row++) {
			for (let col = 0; col < cols; col++) {
				grid[row * cols + col] = ApplyRule(grid, row, col);
			}
		}
	}

	// --- Marching squares over integer lattice-edge ids ---
	// vertical edge   (col,row)->(col,row+1): (row * cols + col) << 1
	// horizontal edge (col,row)->(col+1,row): ((row * cols + col) << 1) | 1
	const maxEdge = rows * cols * 2;
	const px = new Float64Array(maxEdge);
	const py = new Float64Array(maxEdge);
	const n1 = new Int32Array(maxEdge).fill(-1);
	const n2 = new Int32Array(maxEdge).fill(-1);
	const used: number[] = [];

	const addEdge = (a: number, b: number): void => {
		if (n1[a] === -1) used.push(a);
		if (n1[b] === -1) used.push(b);
		if (n1[a] === -1) n1[a] = b; else n2[a] = b;
		if (n1[b] === -1) n1[b] = a; else n2[b] = a;
	};

	// Canonical orientation: both cells sharing an edge interpolate from the
	// same start point, so they produce bit-identical crossing coordinates.
	const hPoint = (col: number, row: number, hStart: number, hEnd: number): number => {
		const id = ((row * cols + col) << 1) | 1;
		const t = (0.5 - hStart) / (hEnd - hStart);
		const x0 = box.v1.x + col * cell.w, x1 = x0 + cell.w;
		px[id] = x0 + (x1 - x0) * t;
		py[id] = box.v1.y + row * cell.h;
		return id;
	};

	const vPoint = (col: number, row: number, hStart: number, hEnd: number): number => {
		const id = (row * cols + col) << 1;
		const t = (0.5 - hStart) / (hEnd - hStart);
		const y0 = box.v1.y + row * cell.h, y1 = y0 + cell.h;
		px[id] = box.v1.x + col * cell.w;
		py[id] = y0 + (y1 - y0) * t;
		return id;
	};

	// marching square: read heights straight from the flat field.
	for (let row = 0; row < rows - 1; row++) {
		const o = row * cols;
		for (let col = 0; col < cols - 1; col++) {
			const i = o + col;
			const h1 = grid[i];                // top-left
			const h2 = grid[i + 1];            // top-right
			const h3 = grid[i + cols + 1];     // bottom-right
			const h4 = grid[i + cols];         // bottom-left

			const ind = ((h4 > 0.5 ? 1 : 0) << 3) | ((h3 > 0.5 ? 1 : 0) << 2)
				| ((h2 > 0.5 ? 1 : 0) << 1) | (h1 > 0.5 ? 1 : 0);

			switch (ind) {
				case 0: break;

				case 1:  // p1
					addEdge(hPoint(col, row, h1, h2), vPoint(col, row, h1, h4));
					break;
				case 2:  // p2
					addEdge(vPoint(col + 1, row, h2, h3), hPoint(col, row, h1, h2));
					break;
				case 3:  // p1, p2
					addEdge(vPoint(col + 1, row, h2, h3), vPoint(col, row, h1, h4));
					break;
				case 4:  // p3
					addEdge(hPoint(col, row + 1, h4, h3), vPoint(col + 1, row, h2, h3));
					break;
				case 5:  // p1, p3 (ambiguous)
					addEdge(hPoint(col, row, h1, h2), vPoint(col, row, h1, h4));
					addEdge(hPoint(col, row + 1, h4, h3), vPoint(col + 1, row, h2, h3));
					break;
				case 6:  // p2, p3
					addEdge(hPoint(col, row + 1, h4, h3), hPoint(col, row, h1, h2));
					break;
				case 7:  // p1, p2, p3
					addEdge(hPoint(col, row + 1, h4, h3), vPoint(col, row, h1, h4));
					break;
				case 8:  // p4
					addEdge(vPoint(col, row, h1, h4), hPoint(col, row + 1, h4, h3));
					break;
				case 9:  // p1, p4
					addEdge(hPoint(col, row, h1, h2), hPoint(col, row + 1, h4, h3));
					break;
				case 10: // p2, p4 (ambiguous)
					addEdge(vPoint(col + 1, row, h2, h3), hPoint(col, row, h1, h2));
					addEdge(vPoint(col, row, h1, h4), hPoint(col, row + 1, h4, h3));
					break;
				case 11: // p1, p2, p4
					addEdge(vPoint(col + 1, row, h2, h3), hPoint(col, row + 1, h4, h3));
					break;
				case 12: // p3, p4
					addEdge(vPoint(col, row, h1, h4), vPoint(col + 1, row, h2, h3));
					break;
				case 13: // p1, p3, p4
					addEdge(hPoint(col, row, h1, h2), vPoint(col + 1, row, h2, h3));
					break;
				case 14: // p2, p3, p4
					addEdge(vPoint(col, row, h1, h4), hPoint(col, row, h1, h2));
					break;
				case 15: break;
			}
		}
	}

	// Every crossing has degree 2; walk closed loops in O(E).
	const visited = new Uint8Array(maxEdge);
	const closed: vec2[][] = [];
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

	// Flatten to [x, y, h, ...] for the GPU, straight from the field.
	// const gridDots = new Float32Array(rows * cols * 3);
	// for (let row = 0; row < rows; row++) {
	// 	const y = box.v1.y + row * cell.h;
	// 	for (let col = 0; col < cols; col++) {
	// 		const i = row * cols + col;
	// 		const o = i * 3;
	// 		gridDots[o] = box.v1.x + col * cell.w;
	// 		gridDots[o + 1] = y;
	// 		gridDots[o + 2] = grid[i];
	// 	}
	// }

	return { closed };
};
