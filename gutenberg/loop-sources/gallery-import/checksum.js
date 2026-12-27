const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
	let value = index;

	for (let bit = 0; bit < 8; bit++) {
		value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
	}

	return value;
});

export function formatChecksum(crc) {
	return crc.toString(16).padStart(8, '0');
}

/**
 * CRC-32 of a file, the checksum a ZIP archive keeps of each entry.
 *
 * Not `crypto.subtle`: a site without HTTPS has none, and it would hold a whole
 * video in memory.
 *
 * @param {Blob} blob - file.
 * @return {Promise<string>} eight hex digits.
 */
export async function getChecksum(blob) {
	const reader = blob.stream().getReader();
	let crc = 0xffffffff;

	for (;;) {
		const { done, value } = await reader.read();

		if (done) {
			return formatChecksum((crc ^ 0xffffffff) >>> 0);
		}

		for (let i = 0; i < value.length; i++) {
			crc = TABLE[(crc ^ value[i]) & 0xff] ^ (crc >>> 8);
		}
	}
}
