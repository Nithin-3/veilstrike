import earcut from "earcut";
import { quad } from "../algoCls/quadTree";
import { cam } from "../engine/cam";
import { gameObj } from "../engine/gameObj";
import { vec2 } from "../TypeCls/vec2";
import { navNode } from "../TypeCls/navNode";

export default function navMesh(node: gameObj, tree: quad<navNode>) {
	const candidates = [...cam.fixedObj.get(node.boundingBox)].filter(o => o !== node && node.pointIn(o.vertex[0]));
	const holes = candidates.filter(o => !candidates.some(g => g !== o && g.pointIn(o.vertex[0])));
	const ignoreHash = new Set<number>([
		...node.edgeHash,
		...candidates.flatMap(o => o.edgeHash),
	]);
	// Flatten outer + holes for earcut; holeIndices marks each hole's first vertex.
	const flat: number[] = [];
	for (const v of node.vertex) flat.push(v.x, v.y);
	const holeIndices: number[] = [];
	for (const hole of holes) {
		holeIndices.push(flat.length / 2);
		for (const v of hole.vertex) flat.push(v.x, v.y);
	}

	const points: vec2[] = [];
	for (let i = 0; i < flat.length; i += 2) points.push(new vec2(flat[i], flat[i + 1]));

	const indices = earcut(flat, holeIndices, 2);
	const polys: number[][] = [];
	for (let i = 0; i < indices.length; i += 3) {
		const tri = [indices[i], indices[i + 1], indices[i + 2]];
		const a = points[tri[0]], b = points[tri[1]], c = points[tri[2]];
		const area2 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
		if (area2 === 0) continue;
		if (area2 < 0) [tri[1], tri[2]] = [tri[2], tri[1]]; // normalize to CCW
		polys.push(tri);
	}

	// Greedily merge adjacent convex polygons when the union stays convex.
	const V = points.length + 1;
	const edgeKey = (a: number, b: number): number => a < b ? a * V + b : b * V + a;
	const turn = (a: vec2, b: vec2, c: vec2): number => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
	const isConvex = (a: vec2, b: vec2, c: vec2): boolean => {
		const scale = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y);
		return turn(a, b, c) >= -1e-9 * scale;
	};

	const owners = new Map<number, number[]>();
	for (let i = 0; i < polys.length; i++) {
		const p = polys[i];
		for (let k = 0; k < p.length; k++) {
			const key = edgeKey(p[k], p[(k + 1) % p.length]);
			const list = owners.get(key);
			if (list) list.push(i);
			else owners.set(key, [i]);
		}
	}

	const alive = new Uint8Array(polys.length).fill(1);
	const tryMerge = (i: number, j: number): boolean => {
		const A = polys[i];
		const B = polys[j];
		const keysA = new Set<number>();
		for (let k = 0; k < A.length; k++) keysA.add(edgeKey(A[k], A[(k + 1) % A.length]));

		let k = -1, l = -1, shared = 0;
		for (let t = 0; t < B.length; t++) {
			const key = edgeKey(B[t], B[(t + 1) % B.length]);
			if (!keysA.has(key)) continue;
			shared++;
			l = t;
			for (let u = 0; u < A.length; u++) {
				if (edgeKey(A[u], A[(u + 1) % A.length]) === key) { k = u; break; }
			}
		}
		if (shared !== 1 || k < 0 || l < 0) return false;

		const x = A[k], y = A[(k + 1) % A.length];
		if (B[l] !== y || B[(l + 1) % B.length] !== x) return false;

		const prevA = A[(k - 1 + A.length) % A.length];
		const nextA = A[(k + 2) % A.length];
		const prevB = B[(l - 1 + B.length) % B.length];
		const nextB = B[(l + 2) % B.length];
		if (!isConvex(points[prevB], points[y], points[nextA])) return false;
		if (!isConvex(points[prevA], points[x], points[nextB])) return false;

		const merged: number[] = [];
		for (let t = 0; t < A.length; t++) merged.push(A[(k + 1 + t) % A.length]);
		for (let t = 0; t < B.length - 2; t++) merged.push(B[(l + 2 + t) % B.length]);

		for (let t = 0; t < B.length; t++) {
			const key = edgeKey(B[t], B[(t + 1) % B.length]);
			if (keysA.has(key)) {
				owners.delete(key);
				continue;
			}
			const list = owners.get(key);
			if (!list) continue;
			const idx = list.indexOf(j);
			if (idx !== -1) list[idx] = i;
		}

		polys[i] = merged;
		alive[j] = 0;
		return true;
	};

	const stack: number[] = [];
	for (let i = 0; i < polys.length; i++) stack.push(i);
	while (stack.length) {
		const i = stack.pop()!;
		if (!alive[i]) continue;
		let changed = true;
		while (changed) {
			changed = false;
			const A = polys[i];
			for (let k = 0; k < A.length; k++) {
				const list = owners.get(edgeKey(A[k], A[(k + 1) % A.length]));
				if (!list || list.length !== 2) continue;
				const j = list[0] === i ? list[1] : list[0];
				if (j === i || !alive[j]) continue;
				if (tryMerge(i, j)) {
					changed = true;
					break;
				}
			}
		}
	}

	for (let i = 0; i < polys.length; i++) {
		if (!alive[i]) continue;
		const vertex = polys[i].map(idx => points[idx]);
		const nav = new navNode(vertex, ignoreHash);

		for (const obj of tree.get({ v1: nav.boundingBox.v1.add(-1), v2: nav.boundingBox.v2.add(1) }))
			nav.insertNeighbour(obj)
		tree.inset(nav, nav.boundingBox);
	}

}
