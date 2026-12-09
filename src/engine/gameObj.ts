import { vec2 } from "../TypeCls/vec2";
import { BB } from "../Types/type";

export class gameObj {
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

		this.boundingBox = { v1: new vec2(Infinity, Infinity), v2: new vec2(-Infinity, -Infinity) };
		for (const p of this.vertex) {
			if (p.x < this.boundingBox.v1.x) this.boundingBox.v1.x = p.x;
			if (p.y < this.boundingBox.v1.y) this.boundingBox.v1.y = p.y;
			if (p.x > this.boundingBox.v2.x) this.boundingBox.v2.x = p.x;
			if (p.y > this.boundingBox.v2.y) this.boundingBox.v2.y = p.y;
		}

		this._rotation = value;
	}

	public boundingBox: BB = { v1: new vec2(Infinity, Infinity), v2: new vec2(-Infinity, -Infinity) };

	constructor(public vertex: vec2[], public texture: any) {
		if (this.vertex.length < 3) {
			throw new Error('gameObj requires at least 3 vertices');
		}

		for (const p of this.vertex) {
			if (p.x < this.boundingBox.v1.x) this.boundingBox.v1.x = p.x;
			if (p.y < this.boundingBox.v1.y) this.boundingBox.v1.y = p.y;
			if (p.x > this.boundingBox.v2.x) this.boundingBox.v2.x = p.x;
			if (p.y > this.boundingBox.v2.y) this.boundingBox.v2.y = p.y;
		}

		this._position = this.boundingBox.v1.add(this.boundingBox.v2).div(2);
	}
}
