import apiFetch from '@wordpress/api-fetch';
import { store as blockEditorStore } from '@wordpress/block-editor';

import {
	ALLOWED_MEDIA_TYPES,
	prepareImage,
} from '../gallery-manager/prepare-images';
import { getChecksum } from './checksum';
import { isSystemPath } from './collect';
import { isZipError } from './read-zip';

/**
 * The editor's `mediaUpload` sends every file of a selection at once, which a
 * shared host answers with 429 or 503 past a few dozen files; here it is given
 * one file per call, a few at a time.
 */

const MAX_IN_FLIGHT = 3;
const PLACE_INTERVAL = 1000;

// The server reads as much from its disk to compare the files of one request.
const MAX_COMPARED_SIZE = 200 * 1024 * 1024;

const compare = new Intl.Collator(undefined, {
	numeric: true,
	sensitivity: 'base',
}).compare;

// Replaced on every change: `useSyncExternalStore` compares snapshots by reference.
const imports = new Map();
const jobs = new Map();
const contexts = new Map();
const finished = new Map();
const timers = new Map();
const listeners = new Set();
let sequence = 0;

export function subscribe(listener) {
	listeners.add(listener);

	return () => listeners.delete(listener);
}

/**
 * The import of a loop.
 *
 * @param {string} clientId - loop client id.
 * @return {Object|null} `{ items, preparing, duplicates, unsupported, cancels,
 *                       queryType }`, each
 *                       item `{ key, name, path, status, error }`, status one
 *                       of `queued`, `uploading`, `done`, `failed`, `canceled`.
 */
export function getImport(clientId) {
	return imports.get(clientId) || null;
}

export function isActive(state) {
	return (
		!!state &&
		(state.preparing > 0 ||
			state.items.some(({ status }) =>
				['queued', 'uploading'].includes(status)
			))
	);
}

function onBeforeUnload(event) {
	event.preventDefault();
	// Chrome below 119 asks only when `returnValue` is set.
	event.returnValue = '';
}

/**
 * Whether any loop of the page is importing.
 *
 * @return {boolean} true while one is.
 */
export function isImporting() {
	return Array.from(imports.values()).some(isActive);
}

let isGuarded = false;

function guardUnload() {
	const shouldGuard = isImporting();

	if (shouldGuard !== isGuarded) {
		isGuarded = shouldGuard;
		window[shouldGuard ? 'addEventListener' : 'removeEventListener'](
			'beforeunload',
			onBeforeUnload
		);
	}
}

function setImport(clientId, state) {
	if (state) {
		imports.set(clientId, state);
	} else {
		imports.delete(clientId);
		contexts.delete(clientId);
	}

	guardUnload();
	for (const listener of listeners) {
		listener();
	}
}

function updateItems(clientId, update) {
	const state = imports.get(clientId);

	if (state) {
		setImport(clientId, {
			...state,
			items: state.items.map((item) => update(item) || item),
		});
	}
}

/**
 * The MIME type the site gives a file of this name.
 *
 * @param {string} name             - file name.
 * @param {Object} allowedMimeTypes - `{ 'jpg|jpeg|jpe': 'image/jpeg' }`.
 * @return {string} MIME type, or an empty string.
 */
function getMimeType(name, allowedMimeTypes) {
	const extension = name.split('.').pop().toLowerCase();
	const match = Object.entries(allowedMimeTypes || {}).find(([extensions]) =>
		extensions.split('|').includes(extension)
	);

	return match ? match[1] : '';
}

function getGallery(registry, clientId) {
	return (
		registry.select(blockEditorStore).getBlockAttributes(clientId)
			?.imagesQuery?.images || []
	);
}

/**
 * Whether the content of an item is still to be read.
 *
 * @param {Object} file - item.
 * @return {boolean} false also for an item that has none to read.
 */
function isUnread(file) {
	return undefined === file.checksum && !!file.getFile;
}

/**
 * Read the checksum of an item into it, `null` when it cannot be read.
 *
 * @param {Object} file - item.
 */
async function readChecksum(file) {
	try {
		file.checksum = await getChecksum(new Blob([await file.getFile()]));
	} catch {
		// The upload reads the file again and reports what is wrong with it.
		file.checksum = null;
	}
}

/**
 * Items by their name and size.
 *
 * @param {Array} files - items.
 * @return {Map} lists of items by signature.
 */
function groupBySignature(files) {
	const groups = new Map();

	for (const file of files) {
		groups.set(file.signature, [
			...(groups.get(file.signature) || []),
			file,
		]);
	}

	return groups;
}

/**
 * Whether two items of one name and size are the same file.
 *
 * An item that makes its attachment itself has no content to compare, so its
 * name and size decide. An item a canceled import left unread is not called a
 * duplicate.
 *
 * @param {Object} a - item.
 * @param {Object} b - item.
 * @return {boolean} true for the same file.
 */
function isSameFile(a, b) {
	if (isUnread(a) || isUnread(b)) {
		return false;
	}

	return (
		undefined === a.checksum ||
		undefined === b.checksum ||
		(null !== a.checksum && a.checksum === b.checksum)
	);
}

/**
 * Files the attachments were uploaded from, by name, size and the checksum of
 * those that carry one.
 *
 * @param {Array} ids   - attachment ids.
 * @param {Array} files - items.
 * @return {Promise<Array>} the matching items.
 */
async function matchFiles(ids, files) {
	if (!ids.length || !files.length) {
		return [];
	}

	try {
		const { response } = await apiFetch({
			path: '/visual-portfolio/v1/gallery_file_matches',
			method: 'POST',
			data: {
				ids,
				files: files.map(({ name, size, checksum }) => ({
					name,
					size,
					checksum,
				})),
			},
		});

		return (response?.matches || []).map((index) => files[index]);
	} catch {
		return [];
	}
}

/**
 * Files the gallery already holds.
 *
 * Reading every file of a large folder takes long, so only those whose name
 * and size match are read and compared.
 *
 * @param {Array}    ids       - attachment ids of the gallery.
 * @param {Array}    files     - candidate items.
 * @param {Function} isStopped - whether the import was canceled meanwhile.
 * @return {Promise<Set>} the items it holds.
 */
async function findInGallery(ids, files, isStopped) {
	const held = new Set();
	const named = await matchFiles(
		ids,
		files.map((file) => ({ file, name: file.name, size: file.size }))
	);
	let batch = [];
	let batchSize = 0;

	const confirm = async () => {
		for (const file of await matchFiles(ids, batch)) {
			held.add(file);
		}

		batch = [];
		batchSize = 0;
	};

	for (const { file } of named) {
		if (isStopped()) {
			return held;
		}

		if (isUnread(file)) {
			await readChecksum(file);
		}

		if (undefined === file.checksum) {
			held.add(file);
		} else if (null !== file.checksum) {
			if (batchSize + file.size > MAX_COMPARED_SIZE) {
				await confirm();
			}

			batch.push(file);
			batchSize += file.size;
		}
	}

	await confirm();

	return held;
}

/**
 * Put the finished images into the gallery, in the order of the import.
 *
 * Each goes after the nearest earlier item of the import already in the
 * gallery, or else before the nearest later one. They are put in together, at
 * most once a second: every change of a gallery of a thousand images keeps
 * the editor busy for most of a second.
 *
 * @param {string} clientId - loop client id.
 */
function placeImages(clientId) {
	clearTimeout(timers.get(clientId));
	timers.delete(clientId);

	const batch = (finished.get(clientId) || []).sort(
		(a, b) => a.job.seq - b.job.seq
	);

	finished.delete(clientId);

	const state = imports.get(clientId);

	if (!batch.length || !state) {
		return;
	}

	const context = contexts.get(clientId);
	const { registry } = context;
	const attributes = registry
		.select(blockEditorStore)
		.getBlockAttributes(clientId);

	if (!attributes) {
		setImport(clientId, null);
		return;
	}

	const original = attributes.imagesQuery?.images || [];
	const images = [...original];
	const placed = state.items.map(({ key }) => jobs.get(key));

	batch.forEach(({ job, media }) => {
		if (images.some((image) => image.id === media.id)) {
			return;
		}

		const others = placed
			.filter((other) => other !== job && other.id)
			.map((other) => ({
				seq: other.seq,
				index: images.findIndex((image) => image.id === other.id),
			}))
			.filter(({ index }) => -1 !== index);
		const before = others
			.filter(({ seq }) => seq < job.seq)
			.sort((a, b) => b.seq - a.seq)[0];
		const after = others
			.filter(({ seq }) => seq > job.seq)
			.sort((a, b) => a.seq - b.seq)[0];
		let at = images.length;

		if (before) {
			at = before.index + 1;
		} else if (after) {
			at = after.index;
		}

		images.splice(
			at,
			0,
			// A record of the REST API names its address `source_url`.
			prepareImage({ ...media, url: media.url || media.source_url })
		);
	});

	// A loop the user moved to another source meanwhile keeps it.
	const isFirstImage =
		!original.length && attributes.queryType === state.queryType;

	const { __unstableMarkLastChangeAsPersistent, updateBlockAttributes } =
		registry.dispatch(blockEditorStore);

	// The editor would fold the images into the change of the gallery before
	// the import, and undo both at once.
	if (!context.hasPlaced) {
		context.hasPlaced = true;
		__unstableMarkLastChangeAsPersistent();
	}

	updateBlockAttributes(clientId, {
		...(isFirstImage ? { queryType: 'images' } : {}),
		imagesQuery: { ...attributes.imagesQuery, images },
	});
}

function queueImage(clientId, job, media) {
	job.id = media.id;

	if (!finished.has(clientId)) {
		finished.set(clientId, []);
	}

	finished.get(clientId).push({ job, media });

	if (!timers.has(clientId)) {
		timers.set(
			clientId,
			setTimeout(() => placeImages(clientId), PLACE_INTERVAL)
		);
	}
}

/**
 * Upload one file through the editor, one per call.
 *
 * A file is reported as a blob preview first, without an id, then as the saved
 * attachment. Only that one settles the upload.
 *
 * @param {Function} mediaUpload - the editor's upload setting.
 * @param {File}     file        - file.
 * @return {Promise<Object>} attachment.
 */
function uploadFile(mediaUpload, file) {
	return new Promise((resolve, reject) =>
		mediaUpload({
			filesList: [file],
			allowedTypes: ALLOWED_MEDIA_TYPES,
			onFileChange: ([media]) => {
				if (media?.id && media.url) {
					resolve(media);
				}
			},
			onError: reject,
		})
	);
}

// The editor's `mediaUpload` reports a refused file with a plain string.
function getErrorMessage(error) {
	if ('string' === typeof error) {
		return error;
	}

	return isZipError(error) ? 'archive' : error?.message || '';
}

async function run(clientId, key) {
	const job = jobs.get(key);

	updateItems(clientId, (item) =>
		item.key === key ? { ...item, status: 'uploading' } : null
	);

	let change;

	try {
		const media = job.run
			? await job.run()
			: await uploadFile(
					contexts.get(clientId).mediaUpload,
					new File([await job.getFile()], job.name, {
						type: job.type,
					})
				);

		if (!imports.has(clientId)) {
			return;
		}

		queueImage(clientId, job, media);
		change = { status: 'done' };
	} catch (error) {
		change = { status: 'failed', error: getErrorMessage(error) };
	}

	updateItems(clientId, (item) =>
		item.key === key ? { ...item, ...change } : null
	);
	pump(clientId);

	if (!isActive(imports.get(clientId))) {
		placeImages(clientId);
	}
}

function pump(clientId) {
	const state = imports.get(clientId);

	if (!state) {
		return;
	}

	// WordPress picks a free file name before it saves the file, so two uploads
	// of one name at a time can end up in one file.
	const names = state.items
		.filter(({ status }) => 'uploading' === status)
		.map(({ name }) => name.toLowerCase());

	for (const { key, name, status } of state.items) {
		if (names.length >= MAX_IN_FLIGHT) {
			break;
		}

		if ('queued' === status && !names.includes(name.toLowerCase())) {
			names.push(name.toLowerCase());
			run(clientId, key);
		}
	}
}

/**
 * Add files to the gallery of a loop.
 *
 * An item is `{ name, size, path, type, getFile, run, error }`:
 *
 * - Items of one `name` and `size` are duplicates when their data is the same
 *   too, or when one of them has no `getFile()` to read it from; `path` orders
 *   the items, and defaults to the name.
 * - `getFile()` resolves to the file's data, uploaded through the editor; or
 *   `run()` resolves to an attachment record the item made itself, the way
 *   the REST API answers one.
 * - `error` marks an item that cannot be imported, listed as failed.
 *
 * System files are dropped, files of a type the site or the gallery does not
 * take and files the gallery already holds are counted and skipped, and the
 * rest are uploaded in the natural order of their paths.
 *
 * @param {string}        clientId - loop client id.
 * @param {Array|Promise} items    - items, or a promise of them.
 * @param {Object}        context  - `{ registry, mediaUpload, allowedMimeTypes }`.
 */
export async function importItems(clientId, items, context) {
	contexts.set(clientId, context);

	const previous = imports.get(clientId);

	if (previous && !isActive(previous)) {
		for (const { key } of previous.items) {
			jobs.delete(key);
		}
	}

	setImport(
		clientId,
		isActive(previous)
			? { ...previous, preparing: previous.preparing + 1 }
			: {
					items: [],
					preparing: 1,
					duplicates: 0,
					unsupported: 0,
					cancels: 0,
					queryType: context.registry
						.select(blockEditorStore)
						.getBlockAttributes(clientId)?.queryType,
				}
	);

	const { cancels } = imports.get(clientId);
	let collected;

	try {
		collected = await items;
	} catch (error) {
		collected = [{ name: '', path: '', error: getErrorMessage(error) }];
	}

	if (!imports.has(clientId)) {
		return;
	}

	const getQueued = () =>
		imports
			.get(clientId)
			.items.filter(({ status }) => 'canceled' !== status)
			.map(({ key }) => jobs.get(key))
			.filter(({ error }) => !error);
	const failed = [];
	const candidates = [];
	let unsupported = 0;

	[...collected]
		.map((item) => ({
			...item,
			name: item.name || '',
			path: item.path || item.name || '',
		}))
		.filter(({ path }) => !isSystemPath(path))
		.sort((a, b) => compare(a.path, b.path))
		.forEach((item) => {
			const type =
				getMimeType(item.name, context.allowedMimeTypes) ||
				item.type ||
				'';

			if (item.error) {
				failed.push(item);
			} else if (!ALLOWED_MEDIA_TYPES.includes(type.split('/')[0])) {
				unsupported++;
			} else {
				candidates.push({
					...item,
					type,
					signature: `${item.name}|${item.size}`,
				});
			}
		});

	const ids = getGallery(context.registry, clientId)
		.filter(({ id }) => id)
		.map(({ id }) => id);
	const isStopped = () => imports.get(clientId)?.cancels !== cancels;
	const held = await findInGallery(ids, candidates, isStopped);

	if (!imports.has(clientId)) {
		return;
	}

	const missing = candidates.filter((file) => !held.has(file));

	// Another import of the same files may be queued while these are read.
	while (!isStopped()) {
		const unread = [
			...groupBySignature([...getQueued(), ...missing]).values(),
		]
			.filter((namesakes) => namesakes.length > 1)
			.flat()
			.filter(isUnread);

		if (!unread.length) {
			break;
		}

		for (const file of unread) {
			if (!isStopped()) {
				await readChecksum(file);
			}
		}
	}

	if (!imports.has(clientId)) {
		return;
	}

	const known = groupBySignature(getQueued());
	const fresh = missing.filter((file) => {
		const namesakes = known.get(file.signature) || [];

		if (namesakes.some((other) => isSameFile(other, file))) {
			return false;
		}

		known.set(file.signature, [...namesakes, file]);

		return true;
	});
	const isCanceled = isStopped();
	const added = [...failed, ...fresh]
		.sort((a, b) => compare(a.path, b.path))
		.map((item) => {
			const key = `${clientId}:${++sequence}`;

			jobs.set(key, { ...item, seq: sequence });

			return {
				key,
				name: item.name,
				path: item.path,
				status: item.error
					? 'failed'
					: isCanceled
						? 'canceled'
						: 'queued',
				error: item.error || '',
			};
		});

	const state = imports.get(clientId);

	setImport(clientId, {
		...state,
		preparing: state.preparing - 1,
		items: [...state.items, ...added],
		duplicates: state.duplicates + candidates.length - fresh.length,
		unsupported: state.unsupported + unsupported,
	});
	pump(clientId);

	if (!isActive(imports.get(clientId))) {
		placeImages(clientId);
	}
}

/**
 * Stop the files still waiting. Those on their way finish.
 *
 * @param {string} clientId - loop client id.
 */
export function cancelImport(clientId) {
	const state = imports.get(clientId);

	// A canceled import no longer decides the loop's source.
	if (state) {
		setImport(clientId, {
			...state,
			cancels: state.cancels + 1,
			queryType: null,
		});
	}

	updateItems(clientId, (item) =>
		'queued' === item.status ? { ...item, status: 'canceled' } : null
	);
}

export function canRetry(item) {
	const job = jobs.get(item.key);

	return 'failed' === item.status && !!(job?.getFile || job?.run);
}

/**
 * Queue the failed files again.
 *
 * @param {string} clientId - loop client id.
 */
export function retryImport(clientId) {
	updateItems(clientId, (item) =>
		canRetry(item) ? { ...item, status: 'queued', error: '' } : null
	);
	pump(clientId);
}

/**
 * Drop the summary of a finished import.
 *
 * @param {string} clientId - loop client id.
 */
export function dismissImport(clientId) {
	const state = imports.get(clientId);

	if (state && !isActive(state)) {
		placeImages(clientId);

		for (const { key } of state.items) {
			jobs.delete(key);
		}
		setImport(clientId, null);
	}
}
