import earcut from "earcut";
import { vec2 } from "../TypeCls/vec2";
import { BB } from "../Types/type";
import vertexShaderSource from "./gameObj.vert?raw";
import fragmentShaderSource from "./gameObj.frag?raw";

export class gameObj {
	public static readonly vertexShaderSource = vertexShaderSource;

	public static readonly fragmentShaderSource = fragmentShaderSource;

	private _area: number;
	public get area() {
		return this._area;
	}
	private _vertex: vec2[];
	public get vertex(): vec2[] {
		return this._vertex;
	}
	public set vertex(value: vec2[]) {
		if (value.length < 3) {
			throw new Error('gameObj requires at least 3 vertices');
		}
		this._vertex = value;
		this.updateBoundingBox();
		this._position = this.boundingBox.v1.add(this.boundingBox.v2).div(2);
		this.updateTriangle();
		this._area = this.getArea();
	}
	private _position: vec2;
	public get position(): vec2 {
		return this._position;
	}
	public set position(value: vec2) {
		const diff = value.sub(this._position);
		for (let i = 0; i < this.vertex.length; i++)
			this.vertex[i] = this.vertex[i].add(diff);
		this.boundingBox = { v1: this.boundingBox.v1.add(diff), v2: this.boundingBox.v2.add(diff), };
		this._position = value;
	}
	private _rotation: number = 0;
	public get rotation(): number {
		return this._rotation;
	}
	public set rotation(value: number) {
		const diff = value - this._rotation;
		for (let i = 0; i < this.vertex.length; i++) {
			const rel = this.vertex[i].sub(this._position);
			this.vertex[i] = this._position.add(rel.rotate(diff));
		}

		this.updateBoundingBox();

		this._rotation = value;
	}

	public boundingBox: BB = { v1: new vec2(Infinity, Infinity), v2: new vec2(-Infinity, -Infinity) };

	/** Triangle indices into `vertex` (3 per triangle), built by earcut. */
	private _triangle: number[] = [];
	public get triangle(): number[] {
		return this._triangle;
	}

	/**
	 * Packed RGBA color as a 4-byte number (e.g. 0xRRGGBBAA).
	 */
	constructor(vertex: vec2[], public color: number) {
		if (vertex.length < 3) {
			throw new Error('gameObj requires at least 3 vertices');
		}

		this._vertex = vertex;
		this.updateBoundingBox();
		this._position = this.boundingBox.v1.add(this.boundingBox.v2).div(2);
		this.updateTriangle();
		this._area = this.getArea();
	}

	/** Signed area (shoelace); the sign follows the vertex winding order. */
	private getArea(): number {
		let sum = 0;
		for (let i = 0; i < this._vertex.length; i++) {
			const a = this._vertex[i];
			const b = this._vertex[(i + 1) % this._vertex.length];
			sum += a.cross(b);
		}
		return sum / 2;
	}

	private updateBoundingBox(): void {
		this.boundingBox = { v1: new vec2(Infinity, Infinity), v2: new vec2(-Infinity, -Infinity) };
		for (const p of this._vertex) {
			if (p.x < this.boundingBox.v1.x) this.boundingBox.v1.x = p.x;
			if (p.y < this.boundingBox.v1.y) this.boundingBox.v1.y = p.y;
			if (p.x > this.boundingBox.v2.x) this.boundingBox.v2.x = p.x;
			if (p.y > this.boundingBox.v2.y) this.boundingBox.v2.y = p.y;
		}
	}

	private updateTriangle(): void {
		const flat = this._vertex.flatMap((p) => [p.x, p.y]);
		this._triangle = earcut(flat, null, 2);
	}

	/** Flattened triangle coordinates `[x0, y0, x1, y1, ...]` for `gl.TRIANGLES`. */
	public triangleVertices(): Float32Array {
		const out = new Float32Array(this.triangle.length * 2);
		for (let i = 0; i < this.triangle.length; i++) {
			const p = this.vertex[this.triangle[i]];
			out[i * 2] = p.x;
			out[i * 2 + 1] = p.y;
		}
		return out;
	}

	public pointIn(p: vec2): boolean {
		const { v1, v2 } = this.boundingBox;
		if (p.x < v1.x || p.x > v2.x || p.y < v1.y || p.y > v2.y) return false;

		let inside = false;
		const v = this._vertex;
		for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
			const a = v[i];
			const b = v[j];
			if ((a.y > p.y) !== (b.y > p.y) &&
				p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) {
				inside = !inside;
			}
		}
		return inside;
	}
}
