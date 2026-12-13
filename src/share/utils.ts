export const hash = (...nums: number[]): number => {
	let h = 2166136261;

	for (const n of nums) {
		let v = Math.trunc(n);
		h = Math.imul(h ^ v, 16777619);
		h ^= h >>> 13;
	}

	h = Math.imul(h ^ (h >>> 16), 2246822507);
	h = Math.imul(h ^ (h >>> 13), 3266489909);
	h ^= h >>> 16;

	return (h >>> 0) / 4294967295;
};

export const clamp = (min: number, max: number, val: number): number => {
	return Math.min(max, Math.max(min, val));
};

