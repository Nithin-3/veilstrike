import { hash } from "../share/utils";
import { grid, BB } from "../Types/type";
import { vec2 } from "../TypeCls/vec2";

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

const open: string[][] = [];     // chains that still have free ends
const closed: string[][] = [];   // finished loops
const pos = new Map<string, { x: number; y: number }>(); // key -> real coordinates

// remove and return a chain that has `v` at one end, oriented so it ENDS with v
const takeChainEndingAt = (v: string): string[] | null => {
	for (let i = 0; i < open.length; i++) {
		const c = open[i];
		if (c[c.length - 1] === v) { open.splice(i, 1); return c; }
		if (c[0] === v) { open.splice(i, 1); return c.reverse(); }
	}
	return null;
};

const addEdge = (a: { x: number; y: number }, b: { x: number; y: number }) => {
	const ka = `${a.x}#${a.y}`;
	const kb = `${b.x}#${b.y}`;
	pos.set(ka, a);
	pos.set(kb, b);

	const ca = takeChainEndingAt(ka);          // chain ending with a

	if (ca && ca[0] === kb) {                  // other end is b -> loop closed
		closed.push(ca);
		return;
	}

	const cb = takeChainEndingAt(kb);          // chain ending with b

	if (ca && cb) open.push(ca.concat(cb.reverse())); // join two chains
	else if (ca) { ca.push(kb); open.push(ca); }      // extend chain at a
	else if (cb) { cb.push(ka); open.push(cb); }      // extend chain at b
	else open.push([ka, kb]);                  // brand new chain
};


export const cave = (grid: grid, box: BB, seed = 0) => {
	open.length = 0;
	closed.length = 0;
	pos.clear();

	const vectorLerp = (start: { x: number; y: number }, end: { x: number; y: number }, t: number) => ({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t, });
	const lerpEdge = (start: { x: number; y: number }, end: { x: number; y: number }, hStart: number, hEnd: number) => vectorLerp(start, end, hEnd / (hStart + hEnd));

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
					addEdge(lerpEdge(p1, p2, h1, h2), lerpEdge(p1, p4, h1, h4));
					break;
				case 2:  // p2
					addEdge(lerpEdge(p2, p3, h2, h3), lerpEdge(p2, p1, h2, h1));
					break;
				case 3:  // p1, p2
					addEdge(lerpEdge(p2, p3, h2, h3), lerpEdge(p1, p4, h1, h4));
					break;
				case 4:  // p3
					addEdge(lerpEdge(p3, p4, h3, h4), lerpEdge(p3, p2, h3, h2));
					break;
				case 5:  // p1, p3 (ambiguous)
					addEdge(lerpEdge(p1, p2, h1, h2), lerpEdge(p1, p4, h1, h4));
					addEdge(lerpEdge(p3, p4, h3, h4), lerpEdge(p3, p2, h3, h2));
					break;
				case 6:  // p2, p3
					addEdge(lerpEdge(p3, p4, h3, h4), lerpEdge(p2, p1, h2, h1));
					break;
				case 7:  // p1, p2, p3
					addEdge(lerpEdge(p4, p3, h4, h3), lerpEdge(p4, p1, h4, h1));
					break;
				case 8:  // p4
					addEdge(lerpEdge(p4, p1, h4, h1), lerpEdge(p4, p3, h4, h3));
					break;
				case 9:  // p1, p4
					addEdge(lerpEdge(p1, p2, h1, h2), lerpEdge(p4, p3, h4, h3));
					break;
				case 10: // p2, p4 (ambiguous)
					addEdge(lerpEdge(p2, p3, h2, h3), lerpEdge(p2, p1, h2, h1));
					addEdge(lerpEdge(p4, p1, h4, h1), lerpEdge(p4, p3, h4, h3));
					break;
				case 11: // p1, p2, p4
					addEdge(lerpEdge(p3, p2, h3, h2), lerpEdge(p3, p4, h3, h4));
					break;
				case 12: // p3, p4
					addEdge(lerpEdge(p4, p1, h4, h1), lerpEdge(p3, p2, h3, h2));
					break;
				case 13: // p1, p3, p4
					addEdge(lerpEdge(p2, p1, h2, h1), lerpEdge(p2, p3, h2, h3));
					break;
				case 14: // p2, p3, p4
					addEdge(lerpEdge(p1, p4, h1, h4), lerpEdge(p1, p2, h1, h2));
					break;
				case 15: break;
			}
		}
	}
	const toPoints = (chains: string[][]): vec2[][] =>
		chains.map((chain) => chain.map((k) => {
			const p = pos.get(k)!;
			return new vec2(p.x, p.y);
		}));

	return { closed: toPoints(closed), open: toPoints(open) };
}
