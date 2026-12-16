import { cave } from './algo/mapGen';
import { worldSize } from './config/config';
import { cam } from './engine/cam';
import { gameObj } from './engine/gameObj';
import './style.css';

const app = document.querySelector<HTMLCanvasElement>('#FOW');
if (!app) {
	throw new Error('App root element not found');
}

app.width = window.innerWidth;
app.height = window.innerHeight;

const gl = app.getContext('webgl2', { alpha: true, premultipliedAlpha: false });
if (!gl) {
	throw new Error('WebGL2 not supported');
}

const gridSize = { w: 50, h: 50 };
const { closed: polys } = cave(gridSize, worldSize, 3, 4);
console.log(polys.length);

// Build a game object per closed contour and register it in the camera quadtree.
for (const poly of polys) {
	// Random RGB, opaque alpha.
	const color = ((Math.random() * 0x1000000) << 8) | 0xff;
	// const color = 0x00ffa0ff
	const obj = new gameObj(poly, color);
	cam.fixedObj.inset(obj, obj.boundingBox);
}

// Viewport-sized camera.
const camera = new cam(950, worldSize.v1.lerp(worldSize.v2, 0.5));


// Draw outlines over the dots without clearing them.
// camera.renderLines(gl, 0x00000040);

camera.render(gl, 0x000000ff)
window.addEventListener('resize', () => {
	app.width = window.innerWidth;
	app.height = window.innerHeight;
	gl.viewport(0, 0, app.width, app.height);
});


// Camera position limits so the view box stays inside the world.
// const halfW = camera.dim.w / 2;
// const halfH = camera.dim.h / 2;
// const maxX = worldSize.v2.x - halfW;
// const maxY = worldSize.v2.y - halfH;
//
// const center = worldSize.v1.lerp(worldSize.v2, 0.5);
// const maxR = Math.min(maxX - center.x, maxY - center.y);
//
// const radialSpeed = maxR / 50; // world units per second
// const angularSpeed = (Math.PI * 2) / 40; // radians per second
//
// let r = maxR;
// let theta = 0;
// let rDir = -1;
// let last = performance.now();
// // //
// // // // Spiral in toward the world center, then reverse back out, forever.
// const gameloop = (now: number) => {
// 	// Clamp dt so a background tab doesn't teleport the camera.
// 	const dt = Math.min((now - last) / 1000, 0.1);
// 	last = now;
// 	//
// 	// r += rDir * radialSpeed * dt;
// 	// theta += angularSpeed * dt;
// 	//
// 	// if (r <= 0) {
// 	// 	r = 0;
// 	// 	rDir = 1;
// 	// } else if (r >= maxR) {
// 	// 	r = maxR;
// 	// 	rDir = -1;
// 	// }
// 	//
// 	// camera.position = new vec2(
// 	// 	center.x + Math.cos(theta) * r,
// 	// 	center.y + Math.sin(theta) * r,
// 	// );
// 	console.table({ frameTime: dt, fps: 1 / dt });
//
// 	camera.render(gl, 0x14804dff);
// 	requestAnimationFrame(gameloop);
// };
//
// requestAnimationFrame(gameloop);
