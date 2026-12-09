import { hash } from "../share/utils";
import { grid, BB } from "../Types/type";

function smoothstep(t: number): number {
	return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

function valueNoise(x: number, y: number, seed = 0): number {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);

	const tx = smoothstep(x - x0);
	const ty = smoothstep(y - y0);

	// Four lattice corner values (adjacent corners must be +1 apart)
	const a = hash(x0, y0, seed);
	const b = hash(x0 + 1, y0, seed);
	const c = hash(x0, y0 + 1, seed);
	const d = hash(x0 + 1, y0 + 1, seed);

	// Interpolate horizontally
	const top = lerp(a, b, tx);
	const bottom = lerp(c, d, tx);

	// Interpolate vertically
	return lerp(top, bottom, ty);
}



export const cave = (grid: grid, box: BB, seed = 0) => {
	const vectorLerp = (start: { x: number; y: number }, end: { x: number; y: number }, t: number) => ({
		x: start.x + (end.x - start.x) * t,
		y: start.y + (end.y - start.y) * t,
	});
	const lerpEdge = (start: { x: number; y: number }, end: { x: number; y: number }, hStart: number, hEnd: number) =>
		vectorLerp(start, end, (0.5 - hStart) / ((hEnd - hStart) || 1));

	const noiseVal = new Map<string, number>();
	const getNoise = (px: number, py: number): number => {
		const key = `${px}#${py}`;
		const cached = noiseVal.get(key);
		if (cached !== undefined) return cached;
		const v = valueNoise(px, py, seed);
		noiseVal.set(key, v);
		return v;
	};

	for (let y = box.v1.y; y < box.v2.y; y += grid.h) {
		for (let x = box.v1.x; x < box.v2.x; x += grid.w) {

			const p1 = { x, y }; // top-left
			const p2 = { x: x + grid.w, y }; // top-right
			const p3 = { x: x + grid.w, y: y + grid.h }; // bottom-right
			const p4 = { x, y: y + grid.h }; // bottom-left

			const h1 = getNoise(p1.x, p1.y); // top-left
			const h2 = getNoise(p2.x, p2.y); // top-right
			const h3 = getNoise(p3.x, p3.y); // bottom-right
			const h4 = getNoise(p4.x, p4.y); // bottom-left

			const dot1 = h1 > 0.5 ? 0 : 1;
			const dot2 = h2 > 0.5 ? 0 : 1;
			const dot3 = h3 > 0.5 ? 0 : 1;
			const dot4 = h4 > 0.5 ? 0 : 1;

			const ind = (dot4 << 3) | (dot3 << 2) | (dot2 << 1) | dot1;

			switch (ind) {
				case 0: break;

				case 1:  // p1
					p1
					lerpEdge(p1, p2, h1, h2);
					lerpEdge(p1, p4, h1, h4);
					break;
				case 2:  // p2
					p2
					lerpEdge(p2, p3, h2, h3);
					lerpEdge(p2, p1, h2, h1);
					break;
				case 3:  // p1, p2
					p1
					p2
					lerpEdge(p2, p3, h2, h3);
					lerpEdge(p1, p4, h1, h4);
					break;
				case 4:  // p3
					p3
					lerpEdge(p3, p4, h3, h4);
					lerpEdge(p3, p2, h3, h2);
					break;
				case 5:  // p1, p3 (ambiguous)
					p1
					lerpEdge(p1, p2, h1, h2);
					lerpEdge(p1, p4, h1, h4);

					p3
					lerpEdge(p3, p4, h3, h4);
					lerpEdge(p3, p2, h3, h2);
					break;
				case 6:  // p2, p3
					p2
					p3
					lerpEdge(p3, p4, h3, h4);
					lerpEdge(p2, p1, h2, h1);
					break;
				case 7:  // p1, p2, p3
					p1
					p2
					p3
					lerpEdge(p4, p3, h4, h3);
					lerpEdge(p4, p1, h4, h1);
					break;
				case 8:  // p4
					p4
					lerpEdge(p4, p1, h4, h1);
					lerpEdge(p4, p3, h4, h3);
					break;
				case 9:  // p1, p4
					p4
					p1
					lerpEdge(p1, p2, h1, h2);
					lerpEdge(p4, p3, h4, h3);
					break;
				case 10: // p2, p4 (ambiguous)
					p2
					lerpEdge(p2, p3, h2, h3);
					lerpEdge(p2, p1, h2, h1);

					p4
					lerpEdge(p4, p1, h4, h1);
					lerpEdge(p4, p3, h4, h3);
					break;
				case 11: // p1, p2, p4
					p4
					p1
					p2
					lerpEdge(p3, p2, h3, h2);
					lerpEdge(p3, p4, h3, h4);
					break;
				case 12: // p3, p4
					p3
					p4
					lerpEdge(p4, p1, h4, h1);
					lerpEdge(p3, p2, h3, h2);
					break;
				case 13: // p1, p3, p4
					p3
					p4
					p1
					lerpEdge(p2, p1, h2, h1);
					lerpEdge(p2, p3, h2, h3);
					break;
				case 14: // p2, p3, p4
					p2
					p3
					p4
					lerpEdge(p1, p4, h1, h4);
					lerpEdge(p1, p2, h1, h2);
					break;
				case 15: break;
			}

			void [p3, p4, h3, h4, ind];
		}
	}
}
