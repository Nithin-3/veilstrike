#version 300 es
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

