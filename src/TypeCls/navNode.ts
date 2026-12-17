import { hash } from "../share/utils";
import { BB } from "../Types/type";
import { vec2 } from "./vec2";

// snap float coordinates to a grid before hashing; 1e4 => ~0.0001 unit tolerance
const QUANT = 1e4;
const quantize = (n: number): number => Math.round(n * QUANT);

export class navNode {

	neig: { node: navNode; dist: vec2 }[] = [];
	edgeHash: number[] = [];
	center: vec2;
	readonly boundingBox: BB = { v1: new vec2(Infinity, Infinity), v2: new vec2(-Infinity, -Infinity) };

	constructor(readonly vertex: vec2[], ignoreHash: ReadonlySet<number> = new Set()) {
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
			if (!ignoreHash.has(has)) this.edgeHash.push(has);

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
		const other = new Set(node.edgeHash);
		const hashIdx = this.edgeHash.findIndex(h => other.has(h));
		if (hashIdx === -1) return false;

		const matched = this.edgeHash[hashIdx];
		const nodeIdx = node.edgeHash.indexOf(matched);

		this.neig.push({ node, dist: this.center.sub(node.center) });
		node.neig.push({ node: this, dist: node.center.sub(this.center) });

		this.edgeHash.splice(hashIdx, 1);
		node.edgeHash.splice(nodeIdx, 1);
		return true;
	}

}
