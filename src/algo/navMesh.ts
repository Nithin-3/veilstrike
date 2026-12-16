import { convexPartition, removeHoles } from "poly-partition";
import { cam } from "../engine/cam";
import { gameObj } from "../engine/gameObj";
import { vec2 } from "../TypeCls/vec2";
import { navNode } from "../TypeCls/navNode";

export default function navMesh(node: gameObj) {
	const outer = node.vertex.map(v => ({ x: v.x, y: v.y }));
	const inner = [...cam.fixedObj.get(node.boundingBox)].map(g => g.vertex.map(v => ({ x: v.x, y: v.y })));
	const merged = removeHoles(outer, inner, true);
	const convex = convexPartition(merged, true);
	for (const conv of convex) {
		const vertex = conv.map(p => new vec2(p.x, p.y))

		new navNode(vertex)

	}
}
