import apiFetch from '@wordpress/api-fetch';
import { __ } from '@wordpress/i18n';

import { getChecksum } from '../loop-sources/gallery-import/checksum';
import { isSystemPath } from '../loop-sources/gallery-import/collect';
import { isZipError, readZip } from '../loop-sources/gallery-import/read-zip';

const ROUTE = '/visual-portfolio/v1/gallery-transfer';
const EXPORT_TYPE = 'visual-portfolio/saved-layouts';
const CONFIG = 'config.json';

const MAX_IN_FLIGHT = 3;
const STOP_TIMEOUT = 10000;
const MAX_CONFIG_SIZE = 50 * 1024 * 1024;

// The server reads files of the library from its disk to compare them.
const MAX_COMPARED_SIZE = 200 * 1024 * 1024;
const MAX_COMPARED_FILES = 200;

export function isZipFile(file) {
	return /\.zip$/i.test(file.name);
}

/**
 * Read a gallery archive.
 *
 * An archive a person unpacked and packed again has one more folder around
 * its files; Safari unpacks every download by itself.
 *
 * @param {File} file - archive.
 * @return {Promise<Object|null>} `{ config, entries }`, null when it holds no gallery.
 */
export async function readArchive(file) {
	const all = await readZip(file);
	const [entry] = all
		.filter(
			({ path, size }) =>
				!isSystemPath(path) &&
				size <= MAX_CONFIG_SIZE &&
				path.split('/').pop() === CONFIG &&
				path.split('/').length < 3
		)
		.sort((a, b) => a.path.length - b.path.length);

	if (!entry?.getFile) {
		return null;
	}

	let config;

	try {
		config = JSON.parse(await (await entry.getFile()).text());
	} catch {
		return null;
	}

	if (EXPORT_TYPE !== config?.type || !Array.isArray(config.layouts)) {
		return null;
	}

	const root = entry.path.slice(0, -CONFIG.length);
	const byPath = new Map(all.map((item) => [item.path, item]));

	config.media = (Array.isArray(config.media) ? config.media : []).filter(
		(item) => item?.id && item.name && item.path
	);

	return {
		config,
		entries: new Map(
			config.media.map(({ id, path }) => [id, byPath.get(root + path)])
		),
	};
}

/**
 * What an import of a file would make on this site.
 *
 * @param {Object}  config       - the file's description.
 * @param {?Object} media        - uploaded attachments by image id, for the content of the galleries.
 * @param {boolean} replaceLinks - whether links to the old site lead to this one.
 * @return {Promise<Object>} facts.
 */
export function prepareImport(config, media, replaceLinks = false) {
	return apiFetch({
		path: `${ROUTE}/prepare`,
		method: 'POST',
		data: { file: config, ...(media ? { media } : {}), replaceLinks },
	});
}

/**
 * Create the Saved Layouts of an archive.
 *
 * @param {Object}  config       - the file's description.
 * @param {Object}  media        - uploaded attachments by image id.
 * @param {boolean} replaceLinks - whether links to the old site lead to this one.
 * @param {string}  importId     - the same for each retry, which makes a layout once.
 * @return {Promise<Object>} `{ created, failed, droppedImages }`.
 */
export function createLayouts(config, media, replaceLinks, importId) {
	return apiFetch({
		path: `${ROUTE}/import`,
		method: 'POST',
		data: { file: config, media, replaceLinks, importId },
	});
}

/**
 * Attachments of this site that hold the same files with the same texts.
 *
 * Each is given to one image only: a gallery tells its images apart by their
 * attachments.
 *
 * @param {Array} images - all images of the archive.
 * @param {Array} items  - those to find.
 * @return {Promise<Map>} attachment ids by image id.
 */
async function findUploaded(images, items) {
	const batches = [];
	let compared = 0;

	for (const item of items) {
		const batch = batches.at(-1);

		if (
			!batch ||
			batch.length === MAX_COMPARED_FILES ||
			compared + item.size > MAX_COMPARED_SIZE
		) {
			batches.push([item]);
			compared = item.size;
		} else {
			batch.push(item);
			compared += item.size;
		}
	}

	const found = new Map();
	const taken = new Set(images.map(({ attachment }) => attachment));

	for (const batch of batches) {
		const { matches } = await apiFetch({
			path: `${ROUTE}/matches`,
			method: 'POST',
			data: {
				files: batch.map(
					({
						name,
						size,
						checksum,
						title,
						alt,
						caption,
						description,
						date,
					}) => ({
						name,
						size,
						checksum,
						title,
						alt,
						caption,
						description,
						date,
					})
				),
			},
		});

		batch.forEach(({ id }, index) => {
			const attachment = matches[index].find(
				(candidate) => !taken.has(candidate)
			);

			if (attachment) {
				taken.add(attachment);
				found.set(id, attachment);
			}
		});
	}

	return found;
}

class DamagedFileError extends Error {}

/**
 * Upload one image of an archive with the texts it had in the media library.
 *
 * @param {Object}      item   - image of the description.
 * @param {Object}      entry  - its file in the archive.
 * @param {AbortSignal} signal - gives the upload up.
 * @return {Promise<number>} attachment id.
 */
async function uploadImage(item, entry, signal) {
	let blob;

	try {
		blob = await entry.getFile();

		if ((await getChecksum(blob)) !== entry.checksum) {
			throw new DamagedFileError();
		}
	} catch {
		throw new DamagedFileError();
	}

	const body = new FormData();

	body.append('file', new File([blob], item.name, { type: item.type }));

	for (const [field, value] of [
		['title', item.title],
		['alt_text', item.alt],
		['caption', item.caption],
		['description', item.description],
		['date', item.date],
		['vpf_transfer[size]', entry.size],
		['vpf_transfer[checksum]', entry.checksum],
		['vpf_transfer[title]', item.title],
		['vpf_transfer[caption]', item.caption],
	]) {
		if (undefined !== value) {
			body.append(field, value);
		}
	}

	const { id } = await apiFetch({
		path: '/wp/v2/media',
		method: 'POST',
		body,
		signal,
	});

	return id;
}

/**
 * Whether two uploads at a time can end up in one file: WordPress picks a free
 * name before it saves the file, and `a.jpg` becomes `a-1.jpg` when taken. It
 * also changes or drops signs and spaces, so only letters and digits count.
 *
 * @param {string} first  - file name.
 * @param {string} second - file name.
 * @return {boolean} result.
 */
function isSameFile(first, second) {
	const clean = (name) => name.replace(/[^\p{L}\p{N}]+/gu, '');
	const getBase = (name) => clean(name.replace(/-\d+(?=\.[^.]+$)/, ''));

	return (
		clean(first) === clean(second) ||
		getBase(first) === clean(second) ||
		getBase(second) === clean(first)
	);
}

function isOffline(error) {
	return ['fetch_error', 'offline_error'].includes(error?.code);
}

function onBeforeUnload(event) {
	event.preventDefault();
	// Chrome below 119 asks only when `returnValue` is set.
	event.returnValue = '';
}

/**
 * An import of one archive.
 *
 * Every image is uploaded before `finish` makes the gallery, so a page never
 * shows half of one. `state.step` goes from `reading` to `check`, or to
 * `refused` with a `reason`; `run()` takes it to `upload`, which may pause at
 * `offline`, `stopped` or `failed`, then to `create`, which may end at
 * `unfinished`, and at last to `done`. `stopping` waits a little for the
 * uploads under way: the site may save those files anyway, and the same archive
 * chosen again must find them.
 *
 * An image is `waiting`, `uploading`, `uploaded`, `reused` when the media
 * library has it already, `blocked` when this site cannot take it, or
 * `failed`.
 *
 * @param {File}     file   - archive.
 * @param {Function} finish - makes the gallery, given the description, the
 *                          attachments by image id, `replaceLinks` and an id
 *                          that stays the same when it is called again.
 * @return {Object} `{ getState, subscribe, getFile, run, stop, retry, skipFailed, setReplaceLinks }`.
 */
export function createImport(file, finish) {
	const listeners = new Set();
	// `crypto.randomUUID()` needs HTTPS.
	const importId = `${Date.now()}-${Math.random()}`;
	let controller = new AbortController();
	let stopTimer;
	let entries;
	let state = {
		step: 'reading',
		config: null,
		facts: null,
		images: [],
		replaceLinks: false,
	};

	const set = (change) => {
		const busy = ['upload', 'stopping', 'create'];
		const wasBusy = busy.includes(state.step);

		state = { ...state, ...change };

		const isBusy = busy.includes(state.step);

		if (wasBusy !== isBusy) {
			window[isBusy ? 'addEventListener' : 'removeEventListener'](
				'beforeunload',
				onBeforeUnload
			);
		}

		for (const listener of listeners) {
			listener();
		}
	};

	const setImage = (id, change) =>
		set({
			images: state.images.map((image) =>
				image.id === id ? { ...image, ...change } : image
			),
		});

	const read = async () => {
		let archive;

		try {
			archive = await readArchive(file);
		} catch (error) {
			set({
				step: 'refused',
				reason: isZipError(error) ? 'archive' : 'error',
				message: error.message,
			});
			return;
		}

		if (!archive) {
			set({ step: 'refused', reason: 'foreign' });
			return;
		}

		const { config } = archive;
		const { media } = config;

		({ entries } = archive);

		try {
			const facts = await prepareImport(config);

			if (!facts.layouts?.length) {
				set({ step: 'refused', reason: 'foreign' });
				return;
			}

			if (media.length && !facts.canUpload) {
				set({ step: 'refused', reason: 'rights', config });
				return;
			}

			const images = media.map((item) => {
				const entry = entries.get(item.id);

				return {
					...item,
					size: entry?.size || 0,
					checksum: entry?.checksum,
					status: 'waiting',
				};
			});
			const uploaded = await findUploaded(
				images,
				images.filter(({ checksum }) => checksum)
			);

			set({
				step: 'check',
				config,
				facts,
				images: images.map((image) => {
					const attachment = uploaded.get(image.id);
					let error = facts.blocked[image.id];

					if (attachment) {
						return { ...image, status: 'reused', attachment };
					}

					if (!entries.get(image.id)?.getFile) {
						error = 'missing';
					}

					return error
						? { ...image, status: 'blocked', error }
						: image;
				}),
			});
		} catch (error) {
			set({
				step: 'refused',
				reason: 'vpf_import_newer' === error.code ? 'newer' : 'error',
				message: error.message,
				config,
			});
		}
	};

	const create = async () => {
		set({ step: 'create' });

		try {
			const result = await finish(
				state.config,
				Object.fromEntries(
					state.images
						.filter(({ attachment }) => attachment)
						.map(({ id, attachment }) => [id, attachment])
				),
				state.replaceLinks,
				importId
			);

			set({ step: 'done', result });
		} catch (error) {
			set({ step: 'unfinished', message: error.message });
		}
	};

	const upload = async (image) => {
		const { signal } = controller;

		setImage(image.id, { status: 'uploading' });

		try {
			const attachment = await Promise.race([
				uploadImage(image, entries.get(image.id), signal),
				// WordPress asks a site that failed to resize a photo again and
				// again, and those requests know nothing of the signal.
				new Promise((_, reject) => {
					signal.addEventListener('abort', reject, { once: true });
				}),
			]);

			setImage(image.id, { status: 'uploaded', attachment });
		} catch (error) {
			if (signal.aborted) {
				setImage(image.id, { status: 'waiting', isUnsure: true });
			} else if (isOffline(error) && !image.wasOffline) {
				setImage(image.id, {
					status: 'waiting',
					wasOffline: true,
					isUnsure: true,
				});

				if ('upload' === state.step) {
					set({ step: 'offline' });
				}
			} else {
				const isDamaged = error instanceof DamagedFileError;

				setImage(image.id, {
					status: 'failed',
					message: isDamaged
						? __(
								'The file in the archive is damaged.',
								'visual-portfolio'
							)
						: error?.message || '',
					canRetry: !isDamaged,
					isUnsure: !isDamaged,
					wasOffline: false,
				});
			}
		}

		pump();
	};

	const pump = () => {
		const running = state.images.filter(
			({ status }) => 'uploading' === status
		);

		if ('stopping' === state.step && !running.length) {
			set({ step: 'stopped' });
		}

		if ('upload' !== state.step) {
			return;
		}

		const names = running.map(({ name }) => name.toLowerCase());
		const next = [];

		for (const image of state.images) {
			if (names.length >= MAX_IN_FLIGHT) {
				break;
			}

			if (
				'waiting' === image.status &&
				!image.isUnsure &&
				!names.some((name) =>
					isSameFile(name, image.name.toLowerCase())
				)
			) {
				names.push(image.name.toLowerCase());
				next.push(image);
			}
		}

		if (names.length) {
			next.forEach(upload);
		} else if (
			// `run()` is asking the site about them and goes on by itself.
			state.images.some(({ status }) => 'waiting' === status)
		) {
			return;
		} else if (state.images.some(({ status }) => 'failed' === status)) {
			set({ step: 'failed' });
		} else {
			create();
		}
	};

	// A connection can break after the site saved the file and before it said so.
	const findUnsure = async () => {
		const unsure = state.images.filter(
			({ status, isUnsure }) => 'waiting' === status && isUnsure
		);

		if (!unsure.length) {
			return;
		}

		try {
			const uploaded = await findUploaded(state.images, unsure);

			for (const { id } of unsure) {
				const attachment = uploaded.get(id);

				setImage(id, {
					isUnsure: false,
					...(attachment ? { status: 'uploaded', attachment } : {}),
				});
			}
		} catch {
			// The upload itself says what is wrong.
			for (const { id } of unsure) {
				setImage(id, { isUnsure: false });
			}
		}
	};

	const run = async () => {
		if (!['check', 'offline', 'stopped', 'failed'].includes(state.step)) {
			return;
		}

		if (controller.signal.aborted) {
			controller = new AbortController();
		}

		set({
			step: 'upload',
			// The time left is told from what this run has uploaded.
			startedAt: Date.now(),
			startedWith: state.images
				.filter(({ status }) => 'uploaded' === status)
				.reduce((sum, { size }) => sum + size, 0),
		});
		await findUnsure();
		pump();
	};

	read();

	return {
		getState: () => state,
		getFile: (id) => entries.get(id).getFile(),
		subscribe: (listener) => {
			listeners.add(listener);

			return () => listeners.delete(listener);
		},
		setReplaceLinks: (replaceLinks) => set({ replaceLinks }),
		run,
		stop: () => {
			set({ step: 'stopping' });
			pump();
			// A site that never answers must not hold the dialog.
			clearTimeout(stopTimer);
			stopTimer = setTimeout(() => {
				if ('stopping' === state.step) {
					controller.abort();
				}
			}, STOP_TIMEOUT);
		},
		retry: () => {
			if ('unfinished' === state.step) {
				create();
				return;
			}

			set({
				images: state.images.map((image) =>
					image.canRetry && 'failed' === image.status
						? { ...image, status: 'waiting' }
						: image
				),
			});
			run();
		},
		skipFailed: () => {
			if ('failed' === state.step) {
				create();
			}
		},
	};
}
