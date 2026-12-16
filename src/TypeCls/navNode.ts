import { hash } from "../share/utils";
import { vec2 } from "./vec2";

// snap float coordinates to a grid before hashing; 1e4 => ~0.0001 unit tolerance
const QUANT = 1e4;
const quantize = (n: number): number => Math.round(n * QUANT);

export class navNode {

	neig: (navNode & { dist: vec2 })[] = [];
	edgeHash: number[] = [];
	center: vec2;

	constructor(readonly vertex: vec2[]) {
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

			this.edgeHash.push(hash(hash(ax, ay, bx, by)));
			cx += a.x;
			cy += a.y;
		}
		this.center = new vec2(cx / vertex.length, cy / vertex.length);
	}

	insertNeighbour(node: navNode): boolean {
		const hashIdx = this.edgeHash.findIndex(h => node.edgeHash.includes(h));
		if (hashIdx === -1) return false;

		const matched = this.edgeHash[hashIdx];
		const nodeIdx = node.edgeHash.indexOf(matched);

		this.neig.push(Object.assign(node, { dist: this.center.sub(node.center) }));
		node.neig.push(Object.assign(this, { dist: node.center.sub(this.center) }));

		this.edgeHash.splice(hashIdx, 1);
		node.edgeHash.splice(nodeIdx, 1);
		return true;
	}

}
