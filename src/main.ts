import { cave } from './algo/matchingSqare';
import { worldSize } from './config/config';
import { cam } from './engine/cam';
import { gameObj } from './engine/gameObj';
import { compil } from './engine/webGl';
import './style.css';

const app = document.querySelector<HTMLCanvasElement>('#FOW');
if (!app) {
	throw new Error('App root element not found');
}

app.width = window.innerWidth;
app.height = window.innerHeight;
app.style.width = '100%';
app.style.height = '100%';

const _gl = app.getContext('webgl2');
if (!_gl) {
	throw new Error('WebGL2 not supported');
}
const gl = _gl;

const gridSize = { w: 95, h: 60 };
const { closed: polys } = cave(gridSize, worldSize, 3);
console.log(polys.length, polys[0]?.length);

// Flatten closed contours into line segments: [x1, y1, x2, y2, ...]
const vertices: number[] = [];
for (const poly of polys) {
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i];
		const b = poly[(i + 1) % poly.length];
		vertices.push(a.x, a.y, b.x, b.y);
	}
	const obj = new gameObj(poly, 0x00ff00ff)
	cam.fixedObj.inset(obj, obj.boundingBox)
}

const vertexShaderSource = `#version 300 es
precision mediump float;
in vec2 a_pos;
uniform vec2 u_min;
uniform vec2 u_max;

// Map value from [a, b] to clip space [-1, 1].
vec2 toClipSpace(vec2 x, vec2 a, vec2 b) {
	return 2.0 * (x - a) / (b - a) - 1.0;
}

void main() {
	vec2 clipSpace = toClipSpace(a_pos, u_min, u_max);

	// Flip Y so 0 is at the top like canvas coordinates.
	gl_Position = vec4(clipSpace * vec2(1.0, -1.0), 0.0, 1.0);
}
`;

const fragmentShaderSource = `#version 300 es
precision mediump float;

uniform vec4 u_color;
out vec4 outColor;

void main() {
	outColor = u_color;
}
`;

const program = compil(gl, vertexShaderSource, fragmentShaderSource);

const positionBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);

const positionLocation = gl.getAttribLocation(program, 'a_pos');
gl.enableVertexAttribArray(positionLocation);
gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

const minLocation = gl.getUniformLocation(program, 'u_min');
const maxLocation = gl.getUniformLocation(program, 'u_max');
const colorLocation = gl.getUniformLocation(program, 'u_color');

gl.uniform2f(minLocation, worldSize.v1.x, worldSize.v1.y);
gl.uniform2f(maxLocation, worldSize.v2.x, worldSize.v2.y);
gl.uniform4f(colorLocation, 0.0, 1.0, 0.0, 1.0);

gl.viewport(0, 0, app.width, app.height);
gl.clearColor(0.08, 0.5, 0.3, 1.0);
gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

gl.drawArrays(gl.LINES, 0, vertices.length / 2);

// // Draw grid lines on top.
// const gridVertices: number[] = [];
// for (let x = worldSize.v1.x; x <= worldSize.v2.x; x += gridSize.w) {
// 	gridVertices.push(x, worldSize.v1.y, x, worldSize.v2.y);
// }
// for (let y = worldSize.v1.y; y <= worldSize.v2.y; y += gridSize.h) {
// 	gridVertices.push(worldSize.v1.x, y, worldSize.v2.x, y);
// }

// const gridBuffer = gl.createBuffer();
// gl.bindBuffer(gl.ARRAY_BUFFER, gridBuffer);
// gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(gridVertices), gl.STATIC_DRAW);
// gl.enableVertexAttribArray(positionLocation);
// gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
// gl.uniform4f(colorLocation, 0.25, 0.25, 0.25, 1.0);
// gl.drawArrays(gl.LINES, 0, gridVertices.length / 2);
