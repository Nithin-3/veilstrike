
export const compil = (gl: WebGLRenderingContext, vertexShaderSource: string, fragmentShaderSource: string): WebGLProgram => {
	function compileShader(type: number, source: string): WebGLShader {
		const shader = gl.createShader(type);
		if (!shader) throw new Error('Failed to create shader');
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
			const info = gl.getShaderInfoLog(shader) ?? 'Unknown shader compile error';
			gl.deleteShader(shader);
			throw new Error(info);
		}
		return shader;
	}

	const vertexShader = compileShader(gl.VERTEX_SHADER, vertexShaderSource);
	const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentShaderSource);
	const program = gl.createProgram();
	if (!program) throw new Error('Failed to create program');
	gl.attachShader(program, vertexShader);
	gl.attachShader(program, fragmentShader);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		const info = gl.getProgramInfoLog(program) ?? 'Unknown program link error';
		gl.deleteProgram(program);
		throw new Error(info);
	}
	gl.useProgram(program);
	return program;
}
