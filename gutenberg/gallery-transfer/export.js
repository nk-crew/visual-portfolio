import apiFetch from '@wordpress/api-fetch';
import { addQueryArgs } from '@wordpress/url';

import { getChecksum } from '../loop-sources/gallery-import/checksum';
import { createZip } from './zip-writer';

const ROUTE = '/visual-portfolio/v1/gallery-transfer';
const MAX_IN_FLIGHT = 3;

/**
 * What to export: `{ ids }` of Saved Layouts, or `{ gallery: { title, content } }`.
 *
 * @param {Object}  source - what to export.
 * @param {boolean} images - whether its images go along.
 * @return {Promise<Object>} description of the galleries.
 */
export function fetchExport(source, images) {
	return apiFetch({
		path: `${ROUTE}/export`,
		method: 'POST',
		data: { ...source, images },
	});
}

/**
 * The file of an image. Only an administrator gets it from the server's disk;
 * for others `urls` has its address, and the web server decides. One kept on
 * another host has no `sizes` and is taken from there.
 *
 * @param {Object}      item   - image of the description.
 * @param {string}      size   - `original` or `web`.
 * @param {AbortSignal} signal - stops the download.
 * @return {Promise<Blob>} file.
 */
async function fetchFile(item, size, signal) {
	const isHere = undefined !== item.sizes[size];
	const url = isHere ? item.urls[size] : item.url;
	const response = url
		? await window.fetch(url, { signal })
		: await apiFetch({
				path: addQueryArgs(`${ROUTE}/file/${item.id}`, { size }),
				parse: false,
				signal,
			});

	if (!response.ok) {
		throw new Error(response.statusText);
	}

	const blob = await response.blob();

	// By its address a file can come optimized to another format, and an error
	// can come in its place as if nothing happened.
	const [kind] = item.type.split('/');
	const isFile = url
		? blob.size > 0 &&
			// A server names a format it does not know this way, or not at all.
			(['', 'application/octet-stream'].includes(blob.type) ||
				blob.type.startsWith(`${kind}/`))
		: blob.size === item.sizes[size];

	if (!isFile) {
		throw new Error();
	}

	return blob;
}

/**
 * Download the images of an export, a few at a time.
 *
 * @param {Array}       media      - images of the description.
 * @param {string}      size       - `original` or `web`.
 * @param {Map}         files      - downloaded files by image id, filled in place.
 * @param {AbortSignal} signal     - stops the download.
 * @param {Function}    onProgress - called after each image.
 * @return {Promise<Array>} images that could not be downloaded.
 */
export async function downloadImages(media, size, files, signal, onProgress) {
	const queue = media.filter(({ id }) => !files.has(id));
	const failed = [];

	const work = async () => {
		while (queue.length && !signal.aborted) {
			const item = queue.shift();

			try {
				const blob = await fetchFile(item, size, signal);

				files.set(item.id, { blob, checksum: await getChecksum(blob) });
			} catch {
				failed.push(item);
			}

			onProgress(files.size + failed.length);
		}
	};

	await Promise.all(Array.from({ length: MAX_IN_FLIGHT }, work));

	return media.filter((item) => failed.includes(item));
}

/**
 * The archive of an export.
 *
 * Its images are numbered in the order of the gallery, so the archive also
 * makes sense to a person who opens it, and no two of them share a path.
 *
 * @param {Object} data  - description from `fetchExport()`.
 * @param {Map}    files - downloaded files by image id.
 * @return {Promise<Blob>} archive.
 */
export async function packExport({ missing, ...data }, files) {
	const packed = data.media.filter(({ id }) => files.has(id));
	const digits = Math.max(3, `${packed.length}`.length);
	const media = packed.map(({ sizes, urls, ...item }, index) => ({
		...item,
		path: `images/${`${index + 1}`.padStart(digits, '0')}-${item.name}`,
		size: files.get(item.id).blob.size,
	}));
	const config = new Blob([JSON.stringify({ ...data, media }, null, '\t')]);

	return createZip([
		{
			path: 'config.json',
			blob: config,
			checksum: await getChecksum(config),
		},
		...media.map(({ id, path }) => ({ path, ...files.get(id) })),
	]);
}

/**
 * Hand a file to the browser's downloads.
 *
 * @param {Blob}   blob - file.
 * @param {string} name - its name.
 */
export function saveFile(blob, name) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');

	link.href = url;
	link.download = name;
	link.click();
	// A large file is still being copied when the click returns.
	setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * Name of an export file.
 *
 * @param {string[]} titles    - titles of the galleries in it.
 * @param {string}   extension - `zip` or `json`.
 * @return {string} name.
 */
export function getFileName(titles, extension) {
	const name =
		1 === titles.length
			? titles[0]
					.toLowerCase()
					.replace(/[^\p{L}\p{N}]+/gu, '-')
					.replace(/(^-|-$)/g, '') || 'saved-layout'
			: 'saved-layouts';

	return `${name}.${extension}`;
}
