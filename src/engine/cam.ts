import { quad } from "../algoCls/quadTree";
import { worldSize } from "../config/config";
import { vec2 } from "../TypeCls/vec2";
import { BB, grid } from "../Types/type";
import { gameObj } from "./gameObj";
import { compil } from "../share/webGl";
import { navNode } from "../TypeCls/navNode";

const bgVertexShaderSource = `#version 300 es
in vec2 a_pos;
void main() {
	gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const bgFragmentShaderSource = `#version 300 es
precision mediump float;
uniform vec4 u_color;
out vec4 outColor;
void main() {
	outColor = u_color;
}
`;
const getHeight = (width: number): number => (width / (window.innerWidth / window.innerHeight));

export class cam {

	static fixedObj = new quad<gameObj>(64, worldSize);
	static moveable = new quad<gameObj>(64, worldSize);
	static debugObj = new quad<gameObj>(64, worldSize);
	static navMesh = new quad<navNode>(20, worldSize)

	public boundingBox!: BB;

	private _dim: grid;
	public get dim(): grid {
		return this._dim;
	}
	public set dim(width: number) {
		this._dim = { w: width, h: getHeight(width) };
		const halfW = this._dim.w / 2;
		const halfH = this._dim.h / 2;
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

	constructor(width: number, postion: vec2) {
		this._dim = { w: width, h: getHeight(width) };
		this.position = postion;

		window.addEventListener('resize', () => {
			this.dim = this._dim.w
		})
	}

	/** Convert a world-space point to canvas pixel coordinates */
	public world2screen(world: vec2): vec2 {
		const { v1, v2 } = this.boundingBox;
		return new vec2((world.x - v1.x) / (v2.x - v1.x) * window.innerWidth, (world.y - v1.y) / (v2.y - v1.y) * window.innerHeight);
	}

	/** Convert a canvas pixel point to world-space coordinates */
	public screen2world(screen: vec2): vec2 {
		const { v1, v2 } = this.boundingBox;
		return new vec2(v1.x + screen.x / window.innerWidth * (v2.x - v1.x), v1.y + screen.y / window.innerHeight * (v2.y - v1.y));
	}

	private _gl: WebGLRenderingContext | null = null;
	private _program: WebGLProgram | null = null;
	private _buffer: WebGLBuffer | null = null;
	private _aPos = -1;
	private _uMin: WebGLUniformLocation | null = null;
	private _uMax: WebGLUniformLocation | null = null;
	private _uTexture: WebGLUniformLocation | null = null;

	/** Per-object 1x1 color textures, invalidated when `color` or the GL context changes. */
	private _textures = new WeakMap<gameObj, { gl: WebGLRenderingContext; tex: WebGLTexture; color: number }>();
	/** Every texture we created, so they can be deleted on context loss/teardown. */
	private _allTextures = new Set<WebGLTexture>();

	private _bgProgram: WebGLProgram | null = null;
	private _bgBuffer: WebGLBuffer | null = null;
	private _bgAPos = -1;
	private _bgUColor: WebGLUniformLocation | null = null;

	private init(gl: WebGLRenderingContext): void {
		if (this._gl === gl && this._program && this._buffer) return;

		// Textures belong to the old context; drop them before re-initializing.
		if (this._gl && this._gl !== gl) this.disposeTextures(this._gl);

		const program = compil(gl, gameObj.vertexShaderSource, gameObj.fragmentShaderSource);
		const buffer = gl.createBuffer();
		if (!buffer) {
			throw new Error('Failed to create buffer');
		}

		const aPos = gl.getAttribLocation(program, 'a_pos');
		if (aPos < 0) {
			throw new Error('Attribute a_pos not found');
		}

		this._gl = gl;
		this._program = program;
		this._buffer = buffer;
		this._aPos = aPos;
		this._uMin = gl.getUniformLocation(program, 'u_min');
		this._uMax = gl.getUniformLocation(program, 'u_max');
		this._uTexture = gl.getUniformLocation(program, 'u_texture');
	}

	/** Lazy 1x1 RGBA texture holding the object's packed color. */
	private textureFor(gl: WebGLRenderingContext, obj: gameObj): WebGLTexture {
		const cached = this._textures.get(obj);
		if (cached && cached.gl === gl && cached.color === obj.color) return cached.tex;

		const c = obj.color;
		const tex = gl.createTexture();
		if (!tex) {
			throw new Error('Failed to create texture');
		}

		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.RGBA,
			1,
			1,
			0,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			new Uint8Array([(c >>> 24) & 0xff, (c >>> 16) & 0xff, (c >>> 8) & 0xff, c & 0xff]),
		);
		// A 1x1 texture is incomplete with the default mipmap filter and samples black.
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

		if (cached) {
			gl.deleteTexture(cached.tex);
			this._allTextures.delete(cached.tex);
		}
		this._allTextures.add(tex);
		this._textures.set(obj, { gl, tex, color: c });
		return tex;
	}

	/** Delete every texture created for `gl` (e.g. before losing the context). */
	public disposeTextures(gl: WebGLRenderingContext): void {
		for (const tex of this._allTextures) gl.deleteTexture(tex);
		this._allTextures.clear();
		this._textures = new WeakMap();
	}


	private initBackground(gl: WebGLRenderingContext): void {
		if (this._gl === gl && this._bgProgram && this._bgBuffer) return;

		const program = compil(gl, bgVertexShaderSource, bgFragmentShaderSource);
		const buffer = gl.createBuffer();
		if (!buffer) {
			throw new Error('Failed to create background buffer');
		}

		const aPos = gl.getAttribLocation(program, 'a_pos');
		if (aPos < 0) {
			throw new Error('Background attribute not found');
		}

		this._gl = gl;
		this._bgProgram = program;
		this._bgBuffer = buffer;
		this._bgAPos = aPos;
		this._bgUColor = gl.getUniformLocation(program, 'u_color');
	}

	/** Paint the viewport with a packed RGBA color, blended over existing pixels. */
	private drawBackground(gl: WebGLRenderingContext, color: number): void {
		this.initBackground(gl);

		gl.useProgram(this._bgProgram);
		gl.bindBuffer(gl.ARRAY_BUFFER, this._bgBuffer);
		gl.enableVertexAttribArray(this._bgAPos);
		gl.vertexAttribPointer(this._bgAPos, 2, gl.FLOAT, false, 0, 0);
		gl.uniform4f(
			this._bgUColor,
			((color >>> 24) & 0xff) / 255,
			((color >>> 16) & 0xff) / 255,
			((color >>> 8) & 0xff) / 255,
			(color & 0xff) / 255,
		);

		// Two triangles covering clip space.
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);

		gl.enable(gl.BLEND);
		gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
		gl.drawArrays(gl.TRIANGLES, 0, 6);
		gl.disable(gl.BLEND);
	}

	/** Objects intersecting the view, largest first so big fills are drawn underneath. */
	private visibleObjects(): gameObj[] {
		const visible = new Set<gameObj>();
		for (const obj of cam.fixedObj.get(this.boundingBox)) visible.add(obj);
		for (const obj of cam.moveable.get(this.boundingBox)) visible.add(obj);

		return [...visible].sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
	}

	render(gl: WebGLRenderingContext, bg?: number): void {
		this.init(gl);
		const program = this._program!;
		const buffer = this._buffer!;

		if (bg) this.drawBackground(gl, bg);


		const visible = this.visibleObjects();

		gl.useProgram(program);
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform1i(this._uTexture, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.enableVertexAttribArray(this._aPos);
		gl.vertexAttribPointer(this._aPos, 2, gl.FLOAT, false, 0, 0);
		gl.uniform2f(this._uMin, this.boundingBox.v1.x, this.boundingBox.v1.y);
		gl.uniform2f(this._uMax, this.boundingBox.v2.x, this.boundingBox.v2.y);

		gl.enable(gl.BLEND);
		gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

		for (const obj of visible) {
			const verts = obj.triangleVertices();
			if (verts.length === 0) continue;

			gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

			gl.bindTexture(gl.TEXTURE_2D, this.textureFor(gl, obj));
			gl.drawArrays(gl.TRIANGLES, 0, verts.length / 2);
		}

		gl.disable(gl.BLEND);
	}

	/**
	 * Draw only the polygon outlines (no fill).
	 * `clear = true` clears to `clearColor` first; `false` paints `clearColor` as a
	 * translucent full-screen background over the existing frame, then draws the lines.
	 */
	renderLines(gl: WebGLRenderingContext, bg: number = 0x00000000): void {
		this.init(gl);
		const program = this._program!;
		const buffer = this._buffer!;

		this.drawBackground(gl, bg);

		const visible = this.visibleObjects();

		gl.useProgram(program);
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform1i(this._uTexture, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.enableVertexAttribArray(this._aPos);
		gl.vertexAttribPointer(this._aPos, 2, gl.FLOAT, false, 0, 0);
		gl.uniform2f(this._uMin, this.boundingBox.v1.x, this.boundingBox.v1.y);
		gl.uniform2f(this._uMax, this.boundingBox.v2.x, this.boundingBox.v2.y);

		for (const obj of visible) {
			const contour = obj.vertex;
			if (contour.length === 0) continue;

			const verts = new Float32Array(contour.length * 2);
			for (let i = 0; i < contour.length; i++) {
				verts[i * 2] = contour[i].x;
				verts[i * 2 + 1] = contour[i].y;
			}

			gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

			gl.bindTexture(gl.TEXTURE_2D, this.textureFor(gl, obj));
			gl.drawArrays(gl.LINE_LOOP, 0, contour.length);
		}
	}

	renderDebug(gl: WebGLRenderingContext, bg: number = 0x00000000) {
		this.init(gl);
		const program = this._program!;
		const buffer = this._buffer!;

		this.drawBackground(gl, bg);

		const visible = new Set<gameObj>();
		for (const obj of cam.debugObj.get(this.boundingBox)) visible.add(obj);
		// const visible = this.visibleObjects();

		gl.useProgram(program);
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform1i(this._uTexture, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.enableVertexAttribArray(this._aPos);
		gl.vertexAttribPointer(this._aPos, 2, gl.FLOAT, false, 0, 0);
		gl.uniform2f(this._uMin, this.boundingBox.v1.x, this.boundingBox.v1.y);
		gl.uniform2f(this._uMax, this.boundingBox.v2.x, this.boundingBox.v2.y);

		gl.enable(gl.BLEND);
		gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

		for (const obj of visible) {
			const contour = obj.vertex;
			if (contour.length === 0) continue;

			const verts = new Float32Array(contour.length * 2);
			for (let i = 0; i < contour.length; i++) {
				verts[i * 2] = contour[i].x;
				verts[i * 2 + 1] = contour[i].y;
			}

			gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

			gl.bindTexture(gl.TEXTURE_2D, this.textureFor(gl, obj));
			gl.drawArrays(gl.LINE_LOOP, 0, contour.length);
		}

		gl.disable(gl.BLEND);
	}
}
