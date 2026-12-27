/**
 * The browser unpacks archives but makes none. Photos and videos are
 * compressed already, so they are stored as they are, and the archive is a
 * list of blobs the browser keeps on the disk, never one buffer in memory.
 */

const MAX_UINT16 = 0xffff;
const MAX_UINT32 = 0xffffffff;
const VERSION = 45;
const UTF8_FLAG = 0x800;

/**
 * Little-endian bytes of a list of numbers.
 *
 * @param {Array} fields - `[ bytes, value ]` pairs.
 * @return {Uint8Array} bytes.
 */
function pack(fields) {
	const view = new DataView(
		new ArrayBuffer(fields.reduce((sum, [bytes]) => sum + bytes, 0))
	);
	let at = 0;

	for (const [bytes, value] of fields) {
		if (8 === bytes) {
			view.setBigUint64(at, BigInt(value), true);
		} else if (4 === bytes) {
			view.setUint32(at, value, true);
		} else {
			view.setUint16(at, value, true);
		}

		at += bytes;
	}

	return new Uint8Array(view.buffer);
}

function getDosTime(date) {
	return (
		(((date.getFullYear() - 1980) << 25) |
			((date.getMonth() + 1) << 21) |
			(date.getDate() << 16) |
			(date.getHours() << 11) |
			(date.getMinutes() << 5) |
			(date.getSeconds() >> 1)) >>>
		0
	);
}

/**
 * Pack files into a ZIP archive, with ZIP64 records past 4 GB or 65,535 files.
 *
 * @param {Array} files - `{ path, blob, checksum }`, the checksum as `getChecksum()` gives it.
 * @return {Blob} archive.
 */
export function createZip(files) {
	const time = getDosTime(new Date());
	const parts = [];
	const directory = [];
	let offset = 0;

	for (const { path, blob, checksum } of files) {
		const name = new TextEncoder().encode(path);
		const crc = Number.parseInt(checksum, 16);
		const isLarge = blob.size >= MAX_UINT32;
		const isFar = offset >= MAX_UINT32;
		const size = isLarge ? MAX_UINT32 : blob.size;
		const sizes = isLarge
			? [
					[8, blob.size],
					[8, blob.size],
				]
			: [];
		const getExtra = (values) =>
			values.length ? [[2, 1], [2, values.length * 8], ...values] : [];
		const localExtra = getExtra(sizes);
		const extra = getExtra([...sizes, ...(isFar ? [[8, offset]] : [])]);
		const getLength = (fields) =>
			fields.reduce((sum, [bytes]) => sum + bytes, 0);
		const common = [
			[2, VERSION],
			[2, UTF8_FLAG],
			[2, 0],
			[4, time],
			[4, crc],
			[4, size],
			[4, size],
			[2, name.length],
		];
		const header = pack([
			[4, 0x04034b50],
			...common,
			[2, getLength(localExtra)],
		]);
		const tail = pack(localExtra);

		parts.push(header, name, tail, blob);
		directory.push(
			pack([
				[4, 0x02014b50],
				[2, VERSION],
				...common,
				[2, getLength(extra)],
				[2, 0],
				[2, 0],
				[2, 0],
				[4, 0],
				[4, isFar ? MAX_UINT32 : offset],
			]),
			name,
			pack(extra)
		);
		offset += header.length + name.length + tail.length + blob.size;
	}

	const directorySize = directory.reduce(
		(sum, { length }) => sum + length,
		0
	);
	const end = offset + directorySize;
	const isZip64 = files.length >= MAX_UINT16 || end >= MAX_UINT32;

	if (isZip64) {
		directory.push(
			pack([
				[4, 0x06064b50],
				[8, 44],
				[2, VERSION],
				[2, VERSION],
				[4, 0],
				[4, 0],
				[8, files.length],
				[8, files.length],
				[8, directorySize],
				[8, offset],
				[4, 0x07064b50],
				[4, 0],
				[8, end],
				[4, 1],
			])
		);
	}

	directory.push(
		pack([
			[4, 0x06054b50],
			[2, 0],
			[2, 0],
			[2, Math.min(files.length, MAX_UINT16)],
			[2, Math.min(files.length, MAX_UINT16)],
			[4, Math.min(directorySize, MAX_UINT32)],
			[4, Math.min(offset, MAX_UINT32)],
			[2, 0],
		])
	);

	return new Blob([...parts, ...directory], { type: 'application/zip' });
}
