import { quad } from "../algoCls/quadTree";
import { worldSize } from "../config/config";
import { vec2 } from "../TypeCls/vec2";
import { BB, grid } from "../Types/type";
import { gameObj } from "./gameObj";

export class cam {

	static fixedObj = new quad<gameObj>(64, worldSize);
	static moveable = new quad<gameObj>(64, worldSize);

	public boundingBox!: BB;

	private _dim: grid;
	public get dim(): grid {
		return this._dim;
	}
	public set dim(value: grid) {
		this._dim = value;

		const halfW = value.w / 2;
		const halfH = value.h / 2;
		const minX = worldSize.v1.x + halfW;
		const maxX = worldSize.v2.x - halfW;
		const minY = worldSize.v1.y + halfH;
		const maxY = worldSize.v2.y - halfH;

		const x = minX <= maxX ? Math.min(Math.max(this._position.x, minX), maxX) : (worldSize.v1.x + worldSize.v2.x) / 2;
		const y = minY <= maxY ? Math.min(Math.max(this._position.y, minY), maxY) : (worldSize.v1.y + worldSize.v2.y) / 2;

		this._position = new vec2(x, y);
		this.boundingBox = {
			v1: new vec2(x - halfW, y - halfH),
			v2: new vec2(x + halfW, y + halfH),
		};
	}

	private _position: vec2 = vec2.ZERO;
	public get position(): vec2 {
		return this._position;
	}
	public set position(value: vec2) {
		const halfW = this._dim.w / 2;
		const halfH = this._dim.h / 2;
		const minX = worldSize.v1.x + halfW;
		const maxX = worldSize.v2.x - halfW;
		const minY = worldSize.v1.y + halfH;
		const maxY = worldSize.v2.y - halfH;

		const x = minX <= maxX ? Math.min(Math.max(value.x, minX), maxX) : (worldSize.v1.x + worldSize.v2.x) / 2;
		const y = minY <= maxY ? Math.min(Math.max(value.y, minY), maxY) : (worldSize.v1.y + worldSize.v2.y) / 2;

		this._position = new vec2(x, y);
		this.boundingBox = {
			v1: new vec2(x - halfW, y - halfH),
			v2: new vec2(x + halfW, y + halfH),
		};
	}

	constructor(dim: grid, postion: vec2) {
		this._dim = dim;
		this.position = postion;
	}

	render() {
		cam.fixedObj.get(this.boundingBox);
		cam.moveable.get(this.boundingBox);
	}
}
