import { cam } from "../engine/cam";
import { navNode } from "../TypeCls/navNode";
import { vec2 } from "../TypeCls/vec2";

class MinHeap<T> {
	private items: { value: T; cost: number }[] = [];
	private index = new Map<T, number>();

	get size(): number {
		return this.items.length;
	}

	peek(): { value: T; cost: number } | undefined {
		return this.items[0];
	}

	set(value: T, cost: number): void {
		const at = this.index.get(value);
		if (at !== undefined) {
			if (cost >= this.items[at].cost) return;
			this.items[at].cost = cost;
			this.siftUp(at);
			return;
		}

		const idx = this.items.length;
		this.items.push({ value, cost });
		this.index.set(value, idx);
		this.siftUp(idx);
	}

	pop(): { value: T; cost: number } | undefined {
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

// Signed area in y-up terms, even though world coordinates are y-down.
// Positive means `c` is to the left of the ray `a -> b`.
const area = (a: vec2, b: vec2, c: vec2): number =>
	(b.x - a.x) * (a.y - c.y) - (b.y - a.y) * (a.x - c.x);

const funnel = (start: vec2, stop: vec2, portals: [vec2, vec2][]): vec2[] => {
	const path: vec2[] = [start];
	let apex = start;
	let left = start;
	let right = start;
	let apexIndex = 0;
	let leftIndex = 0;
	let rightIndex = 0;

	const all: [vec2, vec2][] = [...portals, [stop, stop]];
	for (let i = 0; i < all.length; i++) {
		const [newLeft, newRight] = all[i];

		if (area(apex, right, newRight) >= 0) {
			if (right.equals(apex) || area(apex, left, newRight) < 0) {
				right = newRight;
				rightIndex = i;
			} else {
				path.push(left);
				apex = left;
				apexIndex = leftIndex;
				left = apex;
				right = apex;
				leftIndex = apexIndex;
				rightIndex = apexIndex;
				i = apexIndex;
				continue;
			}
		}

		if (area(apex, left, newLeft) <= 0) {
			if (left.equals(apex) || area(apex, right, newLeft) > 0) {
				left = newLeft;
				leftIndex = i;
			} else {
				path.push(right);
				apex = right;
				apexIndex = rightIndex;
				left = apex;
				right = apex;
				leftIndex = apexIndex;
				rightIndex = apexIndex;
				i = apexIndex;
				continue;
			}
		}
	}

	if (!path[path.length - 1].equals(stop)) path.push(stop);
	return path;
};

export const dijkstra = (start: vec2, stop: vec2): vec2[] | undefined => {
	const findNode = (p: vec2): navNode | null => {
		for (const node of cam.navMesh.get(p))
			if (node.pointIn(p)) return node;

		// `get(vec2)` only searches the leaf, so cells stored on an ancestor can be missed.
		for (const node of cam.navMesh.get(cam.navMesh.box))
			if (node.pointIn(p)) return node;

		return null;
	};

	const stNode = findNode(start);
	const edNode = findNode(stop);
	if (stNode === null || edNode === null) return;
	if (stNode === edNode) return [start, stop];

	const fDist = new Map<navNode, number>([[stNode, 0]]);
	const bDist = new Map<navNode, number>([[edNode, 0]]);
	const fPrev = new Map<navNode, navNode>();
	const bNext = new Map<navNode, navNode>();
	const fDone = new Set<navNode>();
	const bDone = new Set<navNode>();
	const fHeap = new MinHeap<navNode>();
	const bHeap = new MinHeap<navNode>();
	fHeap.set(stNode, 0);
	bHeap.set(edNode, 0);

	let best = Infinity;
	let meet: navNode | null = null;

	while (fHeap.size > 0 && bHeap.size > 0) {
		const fTop = fHeap.peek()!;
		const bTop = bHeap.peek()!;
		if (fTop.cost + bTop.cost >= best) break;

		if (fTop.cost <= bTop.cost) {
			const { value: u, cost } = fHeap.pop()!;
			fDone.add(u);

			const backward = bDist.get(u);
			if (backward !== undefined && cost + backward < best) {
				best = cost + backward;
				meet = u;
			}

			for (const { node: v, dist } of u.neig) {
				if (fDone.has(v)) continue;
				const nextCost = cost + dist.length();
				const prevCost = fDist.get(v);
				if (prevCost !== undefined && prevCost <= nextCost) continue;

				fDist.set(v, nextCost);
				fPrev.set(v, u);
				fHeap.set(v, nextCost);

				const fromEnd = bDist.get(v);
				if (fromEnd !== undefined && nextCost + fromEnd < best) {
					best = nextCost + fromEnd;
					meet = v;
				}
			}
		} else {
			const { value: u, cost } = bHeap.pop()!;
			bDone.add(u);

			const forward = fDist.get(u);
			if (forward !== undefined && cost + forward < best) {
				best = cost + forward;
				meet = u;
			}

			for (const { node: v, dist } of u.neig) {
				if (bDone.has(v)) continue;
				const nextCost = cost + dist.length();
				const prevCost = bDist.get(v);
				if (prevCost !== undefined && prevCost <= nextCost) continue;

				bDist.set(v, nextCost);
				bNext.set(v, u);
				bHeap.set(v, nextCost);

				const fromStart = fDist.get(v);
				if (fromStart !== undefined && nextCost + fromStart < best) {
					best = nextCost + fromStart;
					meet = v;
				}
			}
		}
	}

	if (meet === null) return;

	const route: navNode[] = [];
	let cur: navNode | undefined = meet;
	while (cur !== undefined) {
		route.push(cur);
		cur = fPrev.get(cur);
	}
	route.reverse();
	cur = bNext.get(meet);
	while (cur !== undefined) {
		route.push(cur);
		cur = bNext.get(cur);
	}

	const portals: [vec2, vec2][] = [];
	for (let i = 0; i < route.length - 1; i++) {
		const from = route[i];
		const to = route[i + 1];
		const link = from.neig.find(({ node }) => node === to);
		if (link === undefined) return;
		portals.push(link.edge);
	}

	return funnel(start, stop, portals);
};
