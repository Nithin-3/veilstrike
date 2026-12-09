
export class vec2 {

	static readonly UP = new vec2(0, -1);
	static readonly DOWN = new vec2(0, 1);
	static readonly LEFT = new vec2(-1, 0);
	static readonly RIGHT = new vec2(1, 0);
	static readonly ZERO = new vec2(0, 0);

	constructor(public x: number, public y: number) { }

	add(v: vec2 | number): vec2 {
		if (typeof v === 'number') return new vec2(this.x + v, this.y + v);
		return new vec2(this.x + v.x, this.y + v.y);
	}

	sub(v: vec2 | number): vec2 {
		if (typeof v === 'number') return new vec2(this.x - v, this.y - v);
		return new vec2(this.x - v.x, this.y - v.y);
	}

	mul(v: vec2 | number): vec2 {
		if (typeof v === 'number') return new vec2(this.x * v, this.y * v);
		return new vec2(this.x * v.x, this.y * v.y);
	}

	div(v: vec2 | number): vec2 {
		if (typeof v === 'number') return new vec2(this.x / v, this.y / v);
		return new vec2(this.x / v.x, this.y / v.y);
	}

	equals(v: vec2 | number): boolean {
		if (typeof v === 'number') return this.x === v && this.y === v;
		return this.x === v.x && this.y === v.y;
	}

	dot(v: vec2): number {
		return this.x * v.x + this.y * v.y;
	}

	cross(v: vec2): number {
		return this.x * v.y - this.y * v.x;
	}

	length(): number {
		return Math.hypot(this.x, this.y);
	}

	normalize(): vec2 {
		const len = this.length();
		if (len === 0) return new vec2(0, 0);
		return this.div(len);
	}

	lerp(v: vec2 | number, t: number): vec2 {
		if (typeof v === 'number') {
			return new vec2(this.x + (v - this.x) * t, this.y + (v - this.y) * t);
		}
		return new vec2(this.x + (v.x - this.x) * t, this.y + (v.y - this.y) * t);
	}

	rotate(rad: number): vec2 {
		const cos = Math.cos(rad);
		const sin = Math.sin(rad);
		return new vec2(this.x * cos - this.y * sin, this.x * sin + this.y * cos);
	}

	clone(): vec2 {
		return new vec2(this.x, this.y);
	}
}
