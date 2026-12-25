import { cam } from "../engine/cam";
import { navNode } from "../TypeCls/navNode";
import { vec2 } from "../TypeCls/vec2";

class minOrd<I> {
	private queue: { node: I; rank: number }[] = [];
	private closed: Set<I> = new Set<I>();

	public get size(): number {
		return this.queue.length;
	}

	public insert(node: I, rank: number): void {
		this.queue.push({ node, rank });
	}

	public pop(): { node: I; rank: number } | undefined {
		while (this.queue.length > 0) {
			let best = 0;
			for (let i = 1; i < this.queue.length; i++)
				if (this.queue[i].rank < this.queue[best].rank) best = i;

			const el = this.queue.splice(best, 1)[0];
			if (this.closed.has(el.node)) continue; // stale duplicate, pop again
			this.closed.add(el.node);
			return el;
		}
		return undefined;
	}

	public peek(): { node: I; rank: number } | undefined {
		if (this.queue.length === 0) return undefined;

		return this.queue.reduce((max, item) =>
			item.rank > max.rank ? item : max
		);
	}

	public isClosed(node: I) {
		return this.closed.has(node)
	}
}
const area = (a: vec2, b: vec2, c: vec2): number =>
	(b.x - a.x) * (a.y - c.y) - (b.y - a.y) * (a.x - c.x);

const funnel = (start: vec2, stop: vec2, portals: [vec2, vec2][]): vec2[] => {
	if (portals.length === 0) return [start, stop];

	const path: vec2[] = [start];
	let apex = start;
	let leftIdx = -1;
	let rightIdx = -1;

	portals.push([stop, stop]);
	for (let i = 0; i < portals.length; i++) {
		const [newLeft, newRight] = portals[i];

		if (rightIdx < 0 || area(apex, portals[rightIdx][1], newRight) >= 0) {
			if (rightIdx < 0 || area(apex, portals[leftIdx][0], newRight) < 0) {
				rightIdx = i;
			} else {
				const turn = portals[leftIdx][0];
				path.push(turn);
				apex = turn;
				i = leftIdx;
				leftIdx = -1;
				rightIdx = -1;
				continue;
			}
		}

		if (leftIdx < 0 || area(apex, portals[leftIdx][0], newLeft) <= 0) {
			if (leftIdx < 0 || area(apex, portals[rightIdx][1], newLeft) > 0) {
				leftIdx = i;
			} else {
				const turn = portals[rightIdx][1];
				path.push(turn);
				apex = turn;
				i = rightIdx;
				leftIdx = -1;
				rightIdx = -1;
				continue;
			}
		}
	}

	if (!path[path.length - 1].equals(stop)) path.push(stop);
	return path;
};

type EDGE = [vec2, vec2];
const ethoOruPeru = (apex: vec2, edge1: EDGE, edge2: EDGE): { apex: vec2; edge: EDGE } => {
	const [l1, r1] = edge1;
	const [l2, r2] = edge2;

	// if (apex.equals(l1) || apex.equals(r1) || apex.equals(l2) || apex.equals(r2)) return { apex, edge: edge2 };

	let left = l1;
	let right = r1;

	if (area(apex, right, r2) >= 0) {
		if (area(apex, left, r2) < 0)
			right = r2;
		else
			return { apex: left, edge: edge2 };
	}

	if (area(apex, left, l2) <= 0) {
		if (area(apex, right, l2) > 0)
			left = l2;
		else
			return { apex: right, edge: edge2 };
	}

	return { apex, edge: [left, right] };
};

export const dijkstra = (start: vec2, stop: vec2): vec2[] | undefined => {
	const findNode = (p: vec2): navNode | null => {
		for (const node of cam.navMesh.get(p))
			if (node.pointIn(p)) return node;
		return null;
	};

	const stNode = findNode(start);
	const edNode = findNode(stop);
	if (stNode === null || edNode === null) return;
	if (stNode === edNode) return [start, stop];

	const queue = new minOrd<navNode>();
	const track = new Map<navNode, { node: navNode; edge: [vec2, vec2] }>();
	const apxTrack = new Map<navNode, { apex: vec2; edge: EDGE }>();
	queue.insert(stNode, 0);


	while (queue.size > 0) {
		const { node, rank } = queue.pop()!;
		if (node == edNode) {
			const portal: [vec2, vec2][] = []
			let cur: { node: navNode; edge: [vec2, vec2] } | undefined;
			let key = node;
			while ((cur = track.get(key))) {
				portal.push(cur.edge)
				key = cur.node;
			}
			portal.reverse()
			return funnel(start, stop, portal)
		}

		const portal = apxTrack.get(node)

		for (let idx = 0; idx < node.neig.length; idx++) {
			const nxt = node.neig[idx];
			if (queue.isClosed(nxt.node)) continue;


			if (!portal) {
				apxTrack.set(nxt.node, { apex: start, edge: nxt.edge })
			} else {
				apxTrack.set(nxt.node, ethoOruPeru(portal.apex, portal.edge, nxt.edge))
			}



			const cost = rank + nxt.dist.length()
			queue.insert(nxt.node, cost)
			track.set(nxt.node, { edge: nxt.edge, node })

		}
	}

	return undefined;

}

