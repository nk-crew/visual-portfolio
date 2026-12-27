import { formatChecksum } from './checksum.js';

/**
 * Neither WordPress nor the browser lists the files of an archive, but the
 * browser inflates them (`DecompressionStream`), so only the directory is read
 * here, from the end of the file with `File.slice()`. Each entry is unpacked
 * only when the import asks for it, so an archive of several gigabytes never
 * sits in memory.
 */

const END_OF_DIRECTORY = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_END_OF_DIRECTORY = 0x06064b50;
const DIRECTORY_ENTRY = 0x02014b50;
const DIRECTORY_SIGNATURE = 0x05054b50;
const LOCAL_HEADER = 0x04034b50;

const STORED = 0;
const DEFLATED = 8;

// Code page 437, the encoding of a name without the UTF-8 flag.
const CP437 =
	'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';

class ZipError extends Error {}

async function readView(file, start, end) {
	return new DataView(await file.slice(start, end).arrayBuffer());
}

function getUint64(view, offset) {
	return (
		view.getUint32(offset + 4, true) * 0x100000000 +
		view.getUint32(offset, true)
	);
}

/**
 * A name of the directory that carries no UTF-8 flag.
 *
 * Archivers that set no UTF-8 flag still often write UTF-8, so that is tried
 * first, and code page 437 only where the bytes are not valid UTF-8.
 *
 * @param {Uint8Array} bytes - name bytes.
 * @return {string} name.
 */
function decodeName(bytes) {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return Array.from(bytes, (byte) =>
			byte < 0x80 ? String.fromCharCode(byte) : CP437[byte - 0x80]
		).join('');
	}
}

async function readEndOfDirectory(file, tail, at, tailStart) {
	const end = {
		count: tail.getUint16(at + 10, true),
		size: tail.getUint32(at + 12, true),
		offset: tail.getUint32(at + 16, true),
		end: tailStart + at,
		isZip64: false,
	};

	if (end.end < 20) {
		return end;
	}

	const locatorAt = Math.max(0, at - 20);
	const locator =
		at >= 20 ? tail : await readView(file, end.end - 20, end.end);

	if (ZIP64_LOCATOR === locator.getUint32(locatorAt, true)) {
		const recordOffset = getUint64(locator, locatorAt + 8);

		if (recordOffset + 56 > end.end - 20) {
			return end;
		}

		const record = await readView(file, recordOffset, recordOffset + 56);
		const usesZip64Values =
			0xffff === end.count ||
			0xffffffff === end.size ||
			0xffffffff === end.offset;

		if (
			ZIP64_END_OF_DIRECTORY === record.getUint32(0, true) &&
			(usesZip64Values ||
				getUint64(record, 4) === end.end - 20 - recordOffset - 12)
		) {
			return {
				count: getUint64(record, 32),
				size: getUint64(record, 40),
				offset: getUint64(record, 48),
				end: recordOffset,
				isZip64: true,
			};
		}
	}

	return end;
}

/**
 * Sizes and offset a ZIP64 extra field carries for the values that overflow.
 *
 * @param {DataView} view   - directory.
 * @param {number}   start  - first byte of the extra fields.
 * @param {number}   length - their length.
 * @param {Object}   entry  - entry, updated in place.
 */
function readZip64Extra(view, start, length, entry) {
	let at = start;

	while (at + 4 <= start + length) {
		const id = view.getUint16(at, true);
		const size = view.getUint16(at + 2, true);
		let field = at + 4;

		if (0x0001 === id) {
			for (const key of ['size', 'compressedSize', 'offset']) {
				if (0xffffffff === entry[key]) {
					entry[key] = getUint64(view, field);
					field += 8;
				}
			}

			return;
		}

		at += 4 + size;
	}
}

/**
 * The bytes of one entry, unpacked.
 *
 * @param {File}   file  - the archive.
 * @param {Object} entry - entry of the directory.
 * @return {Promise<Blob>} entry data.
 */
async function readEntry(file, entry) {
	const offsets = [entry.offset, entry.offset + entry.shift];

	for (
		let offset = entry.offset + 2 ** 32;
		offset < file.size;
		offset += 2 ** 32
	) {
		offsets.push(offset);
	}

	let header;
	let offset;

	// A wrapped offset can land on another entry's header, so a candidate
	// counts only when it carries this entry's name.
	for (offset of offsets) {
		header = await readView(file, offset, offset + 30);

		if (
			30 === header.byteLength &&
			LOCAL_HEADER === header.getUint32(0, true) &&
			entry.name.length === header.getUint16(26, true)
		) {
			const name = new Uint8Array(
				await file
					.slice(offset + 30, offset + 30 + entry.name.length)
					.arrayBuffer()
			);

			if (name.every((byte, i) => byte === entry.name[i])) {
				break;
			}
		}

		header = null;
	}

	if (!header) {
		throw new ZipError();
	}

	const start =
		offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
	const data = file.slice(start, start + entry.compressedSize);

	if (STORED === entry.method) {
		return data;
	}

	return new Response(
		data.stream().pipeThrough(new DecompressionStream('deflate-raw'))
	).blob();
}

async function readDirectory(file, end) {
	// macOS Archive Utility writes no ZIP64 records past 4 GB, so its offsets
	// wrap around 2^32. The directory then sits right before its end record,
	// and each entry's offset is off by a multiple of 2^32.
	const start = end.end - end.size;
	const shift = start - end.offset;

	if (end.size < 46) {
		throw new ZipError();
	}

	const view = await readView(file, start, end.end);

	if (DIRECTORY_ENTRY !== view.getUint32(0, true)) {
		throw new ZipError();
	}

	const entries = [];
	let at = 0;
	let records = 0;

	// The entry count wraps past 65,535 the same way, so the directory is read
	// to its last record and only the count's low 16 bits are compared.
	while (
		at + 46 <= view.byteLength &&
		DIRECTORY_ENTRY === view.getUint32(at, true)
	) {
		const flags = view.getUint16(at + 8, true);
		const nameLength = view.getUint16(at + 28, true);
		const extraLength = view.getUint16(at + 30, true);
		const commentLength = view.getUint16(at + 32, true);
		const next = at + 46 + nameLength + extraLength + commentLength;

		if (next > view.byteLength) {
			throw new ZipError();
		}

		const nameBytes = new Uint8Array(
			view.buffer,
			view.byteOffset + at + 46,
			nameLength
		);
		records++;

		const entry = {
			name: nameBytes.slice(),
			// Windows PowerShell 5 writes `\` between folders.
			path: (flags & 0x800
				? new TextDecoder().decode(nameBytes)
				: decodeName(nameBytes)
			).replaceAll('\\', '/'),
			method: view.getUint16(at + 10, true),
			checksum: formatChecksum(view.getUint32(at + 16, true)),
			compressedSize: view.getUint32(at + 20, true),
			size: view.getUint32(at + 24, true),
			offset: view.getUint32(at + 42, true),
			shift,
			isEncrypted: !!(flags & 0x1),
		};

		readZip64Extra(view, at + 46 + nameLength, extraLength, entry);

		at = next;

		if (!entry.path.endsWith('/')) {
			entries.push(entry);
		}
	}

	if (end.isZip64 ? records !== end.count : records % 0x10000 !== end.count) {
		throw new ZipError();
	}

	if (
		at + 6 <= view.byteLength &&
		DIRECTORY_SIGNATURE === view.getUint32(at, true)
	) {
		at += 6 + view.getUint16(at + 4, true);
	}

	if (at !== view.byteLength) {
		throw new ZipError();
	}

	return entries.map((entry) => {
		const result = {
			path: entry.path,
			size: entry.size,
			checksum: entry.checksum,
		};

		if (entry.isEncrypted) {
			result.error = 'encrypted';
		} else if (STORED !== entry.method && DEFLATED !== entry.method) {
			result.error = 'compression';
		} else {
			result.getFile = () => readEntry(file, entry);
		}

		return result;
	});
}

async function tryReadDirectory(file, end) {
	try {
		return await readDirectory(file, end);
	} catch (error) {
		if (!isZipError(error) && !(error instanceof RangeError)) {
			throw error;
		}

		return null;
	}
}

/**
 * The files of an archive.
 *
 * @param {File} file - the archive.
 * @return {Promise<Array>} `{ path, size, checksum, getFile, error }` per file;
 *                          `error` is set on an entry that cannot be unpacked here.
 */
export async function readZip(file) {
	// Keep the ZIP64 locator in view even with a maximum-length comment.
	const tailStart = Math.max(0, file.size - 20 - 22 - 0xffff);
	const tail = await readView(file, tailStart, file.size);
	let hasEmptyDirectory = false;
	let declaredDirectory;

	for (const commentReachesEnd of [true, false]) {
		const declaredDirectoryEnds = [];

		for (let at = tail.byteLength - 22; at >= 0; at--) {
			if (END_OF_DIRECTORY !== tail.getUint32(at, true)) {
				continue;
			}

			const commentStart = at + 22;
			const remaining = tail.byteLength - commentStart;
			const commentLength = tail.getUint16(at + 20, true);

			if (
				commentLength > remaining ||
				(commentLength === remaining) !== commentReachesEnd
			) {
				continue;
			}

			// A comment can enclose a footer pointing to part of its directory.
			if (
				declaredDirectory &&
				(declaredDirectory.at < commentStart ||
					declaredDirectory.at + 22 > commentStart + commentLength)
			) {
				continue;
			}

			const end = await readEndOfDirectory(file, tail, at, tailStart);
			const declaredEnd = end.offset + end.size;

			if (declaredEnd > end.end) {
				continue;
			}

			if (!end.size && !end.count) {
				if (declaredEnd === end.end) {
					return [];
				}

				// A comment can contain an empty footer without naming a directory.
				hasEmptyDirectory = true;
				continue;
			}

			const entries = await tryReadDirectory(file, end);

			if (entries) {
				return entries;
			}

			if (!declaredDirectory && declaredEnd < end.end) {
				declaredDirectoryEnds.push({
					at,
					end: { ...end, end: declaredEnd },
				});
			}
		}

		for (const { at, end } of declaredDirectoryEnds) {
			const entries = await tryReadDirectory(file, end);

			if (entries) {
				declaredDirectory = { at, entries };
				break;
			}
		}
	}

	if (declaredDirectory) {
		return declaredDirectory.entries;
	}

	if (hasEmptyDirectory) {
		return [];
	}

	throw new ZipError();
}

export function isZipError(error) {
	return error instanceof ZipError;
}
