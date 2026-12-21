import { cam } from "../engine/cam";
import { navNode } from "../TypeCls/navNode";
import { vec2 } from "../TypeCls/vec2";

type heapEntry<T> = { value: T; cost: number; apex: vec2, portal: [vec2, vec2], apexC: number };

class MinHeap<T> {
	private items: heapEntry<T>[] = [];
	private index = new Map<T, number>();

	get size(): number {
		return this.items.length;
	}

	constructor(value: T, apex: vec2) {
		this.set(value, 0, 1, apex, [vec2.ZERO, vec2.ZERO])

	}

	peek(): heapEntry<T> | undefined {
		return this.items[0];
	}

	set(value: T, cost: number, apexC: number, apex: vec2, portal: [vec2, vec2]): void {
		const at = this.index.get(value);
		if (at !== undefined) {
			if (cost >= this.items[at].cost) return;
			this.items[at].cost = cost;
			this.items[at].apex = apex;
			this.items[at].apexC = apexC;
			this.items[at].portal = portal;
			this.siftUp(at);
			return;
		}

		const idx = this.items.length;
		this.items.push({ value, cost, apexC, apex, portal });
		this.index.set(value, idx);
		this.siftUp(idx);
	}

	pop(): heapEntry<T> | undefined {
		if (this.items.length === 0) return;
		const top = this.items[0];
		const last = this.items.pop()!;
		this.index.delete(top.value);
		if (this.items.length > 0) {
			this.items[0] = last;
			this.index.set(last.value, 0);
			this.siftDown(0);
		}
		return top;
	}

	private siftUp(i: number): void {
		while (i > 0) {
			const parent = (i - 1) >> 1;
			if (this.items[parent].cost <= this.items[i].cost) break;
			this.swap(parent, i);
			i = parent;
		}
	}

	private siftDown(i: number): void {
		const len = this.items.length;
		while (true) {
			const left = i * 2 + 1;
			const right = left + 1;
			let smallest = i;
			if (left < len && this.items[left].cost < this.items[smallest].cost) smallest = left;
			if (right < len && this.items[right].cost < this.items[smallest].cost) smallest = right;
			if (smallest === i) break;
			this.swap(i, smallest);
			i = smallest;
		}
	}

	private swap(a: number, b: number): void {
		const itemA = this.items[a];
		const itemB = this.items[b];
		this.items[a] = itemB;
		this.items[b] = itemA;
		this.index.set(itemA.value, b);
		this.index.set(itemB.value, a);
	}
}
//
// // Signed area in y-up terms, even though world coordinates are y-down.
// // Positive means `c` is to the left of the ray `a -> b`.
const area = (a: vec2, b: vec2, c: vec2): number =>
	(b.x - a.x) * (a.y - c.y) - (b.y - a.y) * (a.x - c.x);
//
// const funnel = (start: vec2, stop: vec2, portals: [vec2, vec2][]): vec2[] => {
// 	if (portals.length === 0) return [start, stop];
//
// 	const path: vec2[] = [start];
// 	let apex = start;
// 	let leftIdx = -1;
// 	let rightIdx = -1;
//
// 	portals.push([stop, stop]);
// 	for (let i = 0; i < portals.length; i++) {
// 		const [newLeft, newRight] = portals[i];
//
// 		if (rightIdx < 0 || area(apex, portals[rightIdx][1], newRight) >= 0) {
// 			if (rightIdx < 0 || area(apex, portals[leftIdx][0], newRight) < 0) {
// 				rightIdx = i;
// 			} else {
// 				const turn = portals[leftIdx][0];
// 				path.push(turn);
// 				apex = turn;
// 				i = leftIdx;
// 				leftIdx = -1;
// 				rightIdx = -1;
// 				continue;
// 			}
// 		}
//
// 		if (leftIdx < 0 || area(apex, portals[leftIdx][0], newLeft) <= 0) {
// 			if (leftIdx < 0 || area(apex, portals[rightIdx][1], newLeft) > 0) {
// 				leftIdx = i;
// 			} else {
// 				const turn = portals[rightIdx][1];
// 				path.push(turn);
// 				apex = turn;
// 				i = rightIdx;
// 				leftIdx = -1;
// 				rightIdx = -1;
// 				continue;
// 			}
// 		}
// 	}
//
// 	if (!path[path.length - 1].equals(stop)) path.push(stop);
// 	return path;
// };


const getPortal = (apex: vec2, [a1, a2]: [vec2, vec2], [b1, b2]: [vec2, vec2],): { apex: vec2; portal: [vec2, vec2] } => {
	let left = a1;
	let right = a2;

	// tighten the right side
	if (area(apex, right, b2) >= 0) {
		if (area(apex, left, b2) < 0) right = b2;
		else return { apex: left, portal: [b1, b2] }; // right crossed left, turn at left
	}

	// tighten the left side
	if (area(apex, left, b1) <= 0) {
		if (area(apex, right, b1) > 0) left = b1;
		else return { apex: right, portal: [b1, b2] }; // left crossed right, turn at right
	}

	return { apex, portal: [left, right] };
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

	const track = new Map<navNode, { g: number; f: number; prev: navNode | null; apex: vec2 }>([[stNode, { g: 0, f: 0, prev: null, apex: start }]]);
	const heap = new MinHeap<navNode>(stNode, start);
	const closed = new Set<navNode>();

	let meet: navNode | null = null;
	let endApex = start;
	let endPortal: [vec2, vec2] = [vec2.ZERO, vec2.ZERO];

	while (heap.size > 0) {
		const { value, apexC: fApexC, apex: fApex, portal } = heap.pop()!;
		if (closed.has(value)) continue;
		closed.add(value);
		if (value === edNode) {
			meet = value;
			endApex = fApex;
			endPortal = portal;
			break;
		}

		const g = track.get(value)!.g;
		const isStart = value === stNode;

		for (const { node, edge } of value.neig) {
			if (closed.has(node)) continue;

			let apex = fApex;
			let door = edge;
			if (!isStart) {
				const port = getPortal(fApex, portal, edge);
				apex = port.apex;
				door = port.portal;
			}

			const turned = !apex.equals(fApex);
			const apexC = fApexC + (turned ? 1 : 0);
			const nextG = g + (turned ? apex.sub(fApex).length() : 0);
			const f = (nextG + apex.sub(node.center).length() + node.center.sub(stop).length()) * apexC;

			const back = track.get(node);
			if (back !== undefined && back.f <= f) continue;

			track.set(node, { g: nextG, f, prev: value, apex });
			heap.set(node, f, apexC, apex, door);
		}
	}

	if (meet === null) return;

	const path: vec2[] = [];
	for (let cur: navNode | null = meet; cur; cur = track.get(cur)!.prev) {
		const a = track.get(cur)!.apex;
		if (path.length === 0 || !path[path.length - 1].equals(a)) path.push(a);
	}
	path.reverse();

	// the goal is a zero-width portal, so it may force one last turn
	const end = getPortal(endApex, endPortal, [stop, stop]);
	if (!end.apex.equals(endApex)) path.push(end.apex);

	path.push(stop);
	return path;
};
