import { vec2 } from "../TypeCls/vec2";
import { BB } from "../Types/type";

type QuadEntry<T> = { obj: T; loc: vec2 | BB };

export class quad<T> {
	private mid: vec2;

	private entries: QuadEntry<T>[] = [];

	private quad1: quad<T> | null = null;
	private quad2: quad<T> | null = null;
	private quad3: quad<T> | null = null;
	private quad4: quad<T> | null = null;

	constructor(public capacity: number = 64, public box: BB) {
		this.mid = box.v1.lerp(box.v2, 0.5);
	}

	contains(loc: vec2 | BB): boolean {
		if (loc instanceof vec2)
			return loc.x >= this.box.v1.x && loc.x <= this.box.v2.x && loc.y >= this.box.v1.y && loc.y <= this.box.v2.y;
		return loc.v1.x >= this.box.v1.x && loc.v2.x <= this.box.v2.x && loc.v1.y >= this.box.v1.y && loc.v2.y <= this.box.v2.y;
	}

	private intersects(box: BB): boolean {
		return !(box.v2.x < this.box.v1.x || box.v1.x > this.box.v2.x || box.v2.y < this.box.v1.y || box.v1.y > this.box.v2.y);
	}

	private overlaps(loc: vec2 | BB, box: BB): boolean {
		if (loc instanceof vec2)
			return loc.x >= box.v1.x && loc.x <= box.v2.x && loc.y >= box.v1.y && loc.y <= box.v2.y;
		return !(loc.v2.x < box.v1.x || loc.v1.x > box.v2.x || loc.v2.y < box.v1.y || loc.v1.y > box.v2.y);
	}

	inset(obj: T, loc: vec2 | BB): void {
		if (this.quad1 !== null) {
			if (this.quad1.contains(loc)) return this.quad1.inset(obj, loc);
			if (this.quad2!.contains(loc)) return this.quad2!.inset(obj, loc);
			if (this.quad3!.contains(loc)) return this.quad3!.inset(obj, loc);
			if (this.quad4!.contains(loc)) return this.quad4!.inset(obj, loc);
			this.entries.push({ obj, loc });
			return;
		}

		if (this.entries.length < this.capacity) {
			this.entries.push({ obj, loc });
			return;
		}

		this.quad1 = new quad<T>(this.capacity, { v1: this.mid.clone(), v2: this.box.v2.clone() }); // bottom-right
		this.quad2 = new quad<T>(this.capacity, { v1: new vec2(this.box.v1.x, this.mid.y), v2: new vec2(this.mid.x, this.box.v2.y) }); // bottom-left
		this.quad3 = new quad<T>(this.capacity, { v1: this.box.v1.clone(), v2: this.mid.clone() }); // top-left
		this.quad4 = new quad<T>(this.capacity, { v1: new vec2(this.mid.x, this.box.v1.y), v2: new vec2(this.box.v2.x, this.mid.y) }); // top-right

		const copy = [...this.entries];
		this.entries = [];
		for (const p of copy) this.inset(p.obj, p.loc);

		this.inset(obj, loc);
	}

	get(loc: vec2 | BB): Set<T> {
		const found = new Set<T>();

		if (loc instanceof vec2) {
			this.collectPoint(loc, found);
			return found;
		}

		if (!this.intersects(loc)) return found;

		for (const e of this.entries) if (this.overlaps(e.loc, loc)) found.add(e.obj);

		if (this.quad1 !== null) {
			for (const obj of this.quad1.get(loc)) found.add(obj);
			for (const obj of this.quad2!.get(loc)) found.add(obj);
			for (const obj of this.quad3!.get(loc)) found.add(obj);
			for (const obj of this.quad4!.get(loc)) found.add(obj);
		}

		return found;
	}

	private collectPoint(loc: vec2, found: Set<T>): void {
		for (const e of this.entries) {
			if (e.loc instanceof vec2) {
				if (e.loc.equals(loc)) found.add(e.obj);
			} else if (loc.x >= e.loc.v1.x && loc.x <= e.loc.v2.x && loc.y >= e.loc.v1.y && loc.y <= e.loc.v2.y) {
				found.add(e.obj);
			}
		}

		if (this.quad1 !== null) {
			if (this.quad1.contains(loc)) this.quad1.collectPoint(loc, found);
			else if (this.quad2!.contains(loc)) this.quad2!.collectPoint(loc, found);
			else if (this.quad3!.contains(loc)) this.quad3!.collectPoint(loc, found);
			else if (this.quad4!.contains(loc)) this.quad4!.collectPoint(loc, found);
		}
	}
}
