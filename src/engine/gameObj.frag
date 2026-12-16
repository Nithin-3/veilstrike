#version 300 es
precision mediump float;

uniform sampler2D u_texture;
out vec4 outColor;

void main() {
	outColor = texture(u_texture, vec2(0.5));
}
