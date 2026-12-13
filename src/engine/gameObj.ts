import earcut from "earcut";
import { vec2 } from "../TypeCls/vec2";
import { BB } from "../Types/type";

export class gameObj {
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
	}
	private _position: vec2 = vec2.ZERO;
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
	constructor(vertex: vec2[], public texture: number) {
		if (vertex.length < 3) {
			throw new Error('gameObj requires at least 3 vertices');
		}

		this._vertex = vertex;
		this.updateBoundingBox();
		this._position = this.boundingBox.v1.add(this.boundingBox.v2).div(2);
		this.updateTriangle();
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
}
