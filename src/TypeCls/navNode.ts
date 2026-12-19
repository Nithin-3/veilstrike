import { entity } from "../share/entity";
import { hash } from "../share/utils";
import { BB } from "../Types/type";
import { vec2 } from "./vec2";

// snap float coordinates to a grid before hashing; 1e4 => ~0.0001 unit tolerance
const QUANT = 1e4;
const quantize = (n: number): number => Math.round(n * QUANT);

function orientEdge(edge: [vec2, vec2], dir: vec2): [vec2, vec2] {
	const mid = edge[0].add(edge[1]).div(2);
	const v0 = edge[0].sub(mid);
	const v1 = edge[1].sub(mid);
	// In y-down: cross < 0 = LEFT, cross > 0 = RIGHT
	if (dir.cross(v0) <= dir.cross(v1))
		return [edge[0], edge[1]];
	else
		return [edge[1], edge[0]];
}

export class navNode extends entity{

	neig: { node: navNode; dist: vec2; edge: [vec2, vec2] }[] = [];
	edgeHash: Map<number, [vec2, vec2]> = new Map();
	readonly center: vec2;
	readonly boundingBox: BB = { v1: new vec2(Infinity, Infinity), v2: new vec2(-Infinity, -Infinity) };

	constructor(readonly vertex: vec2[], ignoreHash: ReadonlySet<number> = new Set()) {
		super();
		let cx = 0, cy = 0;
		for (let vert = 0; vert < vertex.length; vert++) {
			let a = vertex[vert];
			let b = vertex[(vert + 1) % vertex.length];
			let ax = quantize(a.x);
			let ay = quantize(a.y);
			let bx = quantize(b.x);
			let by = quantize(b.y);

			if (ax > bx || (ax === bx && ay > by))
				[ax, bx, ay, by] = [bx, ax, by, ay];

			const has = hash(ax, ay, bx, by);
			if (!ignoreHash.has(has)) this.edgeHash.set(has, [a, b]);

			cx += a.x;
			cy += a.y;

			if (a.x < this.boundingBox.v1.x) this.boundingBox.v1.x = a.x;
			if (a.y < this.boundingBox.v1.y) this.boundingBox.v1.y = a.y;
			if (a.x > this.boundingBox.v2.x) this.boundingBox.v2.x = a.x;
			if (a.y > this.boundingBox.v2.y) this.boundingBox.v2.y = a.y;
		}
		this.center = new vec2(cx / vertex.length, cy / vertex.length);
	}

	insertNeighbour(node: navNode): boolean {
		for (const has of this.edgeHash.keys()) {
			if (!node.edgeHash.has(has)) continue;

			const edge = this.edgeHash.get(has)!;
			const toNode = node.center.sub(this.center);
			const toThis = this.center.sub(node.center);

			this.neig.push({ node, dist: toThis, edge: orientEdge(edge, toNode) });
			node.neig.push({ node: this, dist: toNode, edge: orientEdge(node.edgeHash.get(has)!, toThis) });

			this.edgeHash.delete(has);
			node.edgeHash.delete(has);

			return true;
		}
		return false;
	}

	pointIn(p: vec2): boolean {
		const { v1, v2 } = this.boundingBox;
		if (p.x < v1.x || p.x > v2.x || p.y < v1.y || p.y > v2.y) return false;

		let inside = false;
		for (let i = 0, j = this.vertex.length - 1; i < this.vertex.length; j = i++) {
			const a = this.vertex[i];
			const b = this.vertex[j];
			if ((a.y > p.y) !== (b.y > p.y) &&
				p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) {
				inside = !inside;
			}
		}
		return inside;
	}
}
