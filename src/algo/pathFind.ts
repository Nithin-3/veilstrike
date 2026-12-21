import { cam } from "../engine/cam";
import { navNode } from "../TypeCls/navNode";
import { vec2 } from "../TypeCls/vec2";

type searchState = {
	node: navNode;
	cost: number;
	prio: number;
	heur: number;
	prev: searchState | null;
	apex: vec2;
	left: vec2;
	right: vec2;
	apexC: number;
	heapIndex: number;
	closed: boolean;
};

class MinHeap {
	private items: searchState[] = [];

	get size(): number {
		return this.items.length;
	}

	push(value: searchState): void {
		const idx = this.items.length;
		this.items.push(value);
		value.heapIndex = idx;
		this.siftUp(idx);
	}

	decrease(value: searchState): void {
		this.siftUp(value.heapIndex);
	}

	pop(): searchState | undefined {
		if (this.items.length === 0) return;
		const top = this.items[0];
		const last = this.items.pop()!;
		top.heapIndex = -1;
		if (this.items.length > 0) {
			this.items[0] = last;
			last.heapIndex = 0;
			this.siftDown(0);
		}
		return top;
	}

	private siftUp(i: number): void {
		while (i > 0) {
			const parent = (i - 1) >> 1;
			if (this.items[parent].prio <= this.items[i].prio) break;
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
			if (left < len && this.items[left].prio < this.items[smallest].prio) smallest = left;
			if (right < len && this.items[right].prio < this.items[smallest].prio) smallest = right;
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
		itemA.heapIndex = b;
		itemB.heapIndex = a;
	}
}

// Signed area in y-up terms, even though world coordinates are y-down.
// Positive means `c` is to the left of the ray `a -> b`.
const area = (a: vec2, b: vec2, c: vec2): number =>
	(b.x - a.x) * (a.y - c.y) - (b.y - a.y) * (a.x - c.x);

const dist = (a: vec2, b: vec2): number => {
	const dx = a.x - b.x;
	const dy = a.y - b.y;
	return Math.sqrt(dx * dx + dy * dy);
};

type portalUpdate = { apex: vec2; left: vec2; right: vec2 };

const getPortal = (apex: vec2, a1: vec2, a2: vec2, b1: vec2, b2: vec2, out: portalUpdate): void => {
	let left = a1;
	let right = a2;

	// tighten the right side
	if (area(apex, right, b2) >= 0) {
		if (area(apex, left, b2) < 0) right = b2;
		else {
			out.apex = left;
			out.left = b1;
			out.right = b2;
			return;
		}
	}

	// tighten the left side
	if (area(apex, left, b1) <= 0) {
		if (area(apex, right, b1) > 0) left = b1;
		else {
			out.apex = right;
			out.left = b1;
			out.right = b2;
			return;
		}
	}

	out.apex = apex;
	out.left = left;
	out.right = right;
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

	const track = new Map<navNode, searchState>();
	const startState: searchState = {
		node: stNode,
		cost: 0,
		prio: 0,
		heur: 0,
		prev: null,
		apex: start,
		left: start,
		right: start,
		apexC: 1,
		heapIndex: -1,
		closed: false,
	};
	track.set(stNode, startState);
	const heap = new MinHeap();
	heap.push(startState);

	const portal: portalUpdate = { apex: start, left: start, right: start };
	let meet: searchState | null = null;

	while (heap.size > 0) {
		const state = heap.pop()!;
		if (state.closed) continue;
		state.closed = true;
		if (state.node === edNode) {
			meet = state;
			break;
		}

		const { cost, apex: fApex, left: fLeft, right: fRight, apexC: fApexC } = state;

		for (const { node, edge } of state.node.neig) {
			const known = track.get(node);
			if (known?.closed) continue;

			getPortal(fApex, fLeft, fRight, edge[0], edge[1], portal);
			const apex = portal.apex;
			const left = portal.left;
			const right = portal.right;

			const turned = !apex.equals(fApex);
			const apexC = fApexC + (turned ? 1 : 0);
			const nextG = cost + (turned ? dist(apex, fApex) : 0);
			const heur = known?.heur ?? dist(node.center, stop);
			const prio = (nextG + dist(apex, node.center) + heur) * apexC;

			if (known !== undefined) {
				if (known.prio <= prio) continue;
				known.cost = nextG;
				known.prio = prio;
				known.prev = state;
				known.apex = apex;
				known.left = left;
				known.right = right;
				known.apexC = apexC;
				heap.decrease(known);
				continue;
			}

			const next: searchState = {
				node,
				cost: nextG,
				prio,
				heur,
				prev: state,
				apex,
				left,
				right,
				apexC,
				heapIndex: -1,
				closed: false,
			};
			track.set(node, next);
			heap.push(next);
		}
	}

	if (meet === null) return;

	const path: vec2[] = [];
	for (let cur: searchState | null = meet; cur; cur = cur.prev) {
		const a = cur.apex;
		if (path.length === 0 || !path[path.length - 1].equals(a)) path.push(a);
	}
	path.reverse();

	// the goal is a zero-width portal, so it may force one last turn
	getPortal(meet.apex, meet.left, meet.right, stop, stop, portal);
	if (!portal.apex.equals(meet.apex)) path.push(portal.apex);

	path.push(stop);
	return path;
};
