import './style.scss';

import {
	Button,
	CheckboxControl,
	__experimentalHStack as HStack,
	Modal,
	ProgressBar,
	Spinner,
	__experimentalText as Text,
	__experimentalVStack as VStack,
} from '@wordpress/components';
import { useEffect, useState, useSyncExternalStore } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import { createImport } from './import';
import { formatBytes, Notes, useStepFocus } from './parts';

const MAX_THUMBS = 6;

/**
 * Images of one status or several.
 *
 * @param {Array}     images   - images of the import.
 * @param {...string} statuses - statuses.
 * @return {Array} images.
 */
function pick(images, ...statuses) {
	return images.filter(({ status }) => statuses.includes(status));
}

function getSize(images) {
	return images.reduce((sum, { size }) => sum + size, 0);
}

function countImages(count) {
	return sprintf(
		// translators: %s - number of images.
		_n('%s image', '%s images', count, 'visual-portfolio'),
		count.toLocaleString()
	);
}

function quote(title) {
	return sprintf(
		// translators: %s - title of a gallery.
		__('“%s”', 'visual-portfolio'),
		title || __('(no title)', 'visual-portfolio')
	);
}

function getHost(config) {
	return `${config?.site || ''}`.replace(/^https?:\/\/(www\.)?/i, '');
}

/**
 * The first pictures of the archive, unpacked for a look.
 *
 * @param {Object}   props         - component props.
 * @param {Array}    props.images  - images of the import.
 * @param {Function} props.getFile - unpacks an image.
 * @return {Element|null} component.
 */
function Thumbs({ images, getFile }) {
	const [urls, setUrls] = useState([]);
	const pictures = images.filter(({ type }) => type?.startsWith('image/'));

	useEffect(() => {
		let isShown = true;
		const made = [];

		(async () => {
			for (const image of pictures.slice(0, MAX_THUMBS)) {
				try {
					const blob = new Blob([await getFile(image.id)], {
						type: image.type,
					});

					if (isShown) {
						made.push(URL.createObjectURL(blob));
						setUrls([...made]);
					}
				} catch {
					// The check names a file that cannot be read.
				}
			}
		})();

		return () => {
			isShown = false;

			for (const url of made) {
				URL.revokeObjectURL(url);
			}
		};
	}, []);

	if (!pictures.length) {
		return null;
	}

	const more = images.length - Math.min(MAX_THUMBS, pictures.length);

	return (
		<div className="vpf-transfer-thumbs" aria-hidden="true">
			{pictures
				.slice(0, MAX_THUMBS)
				.map(({ id }, index) =>
					urls[index] ? (
						<img key={id} src={urls[index]} alt="" />
					) : (
						<span key={id} />
					)
				)}
			{more > 0 && <span>{`+${more.toLocaleString()}`}</span>}
		</div>
	);
}

/**
 * Why files do not come along, a note for each reason.
 *
 * @param {Array}  blocked - images this site cannot take.
 * @param {Object} facts   - what the server said about the file.
 * @return {Array} notes.
 */
function getBlockedNotes(blocked, facts) {
	const notes = {
		size: {
			title: (count) =>
				sprintf(
					// translators: %1$s - number of images, %2$s - size, such as "10 MB".
					_n(
						'%1$s image is over this site’s %2$s upload limit',
						'%1$s images are over this site’s %2$s upload limit',
						count,
						'visual-portfolio'
					),
					count.toLocaleString(),
					formatBytes(facts.maxUploadSize)
				),
			text: __(
				'Raise the limit before importing to bring everything.',
				'visual-portfolio'
			),
		},
		type: {
			title: (count) =>
				sprintf(
					// translators: %s - number of images.
					_n(
						'%s file is of a type this site does not accept',
						'%s files are of a type this site does not accept',
						count,
						'visual-portfolio'
					),
					count.toLocaleString()
				),
		},
		missing: {
			title: (count) =>
				sprintf(
					// translators: %s - number of images.
					_n(
						'%s image cannot be read from the archive',
						'%s images cannot be read from the archive',
						count,
						'visual-portfolio'
					),
					count.toLocaleString()
				),
		},
	};

	return Object.entries(notes)
		.map(([error, { title, text }]) => {
			const files = blocked.filter((image) => image.error === error);

			return (
				files.length > 0 && {
					key: error,
					title: title(files.length),
					text: [
						sprintf(
							// translators: %s - file names.
							__('Left out: %s.', 'visual-portfolio'),
							getNames(files)
						),
						text,
					]
						.filter(Boolean)
						.join(' '),
				}
			);
		})
		.filter(Boolean);
}

function getNames(images) {
	const names = images.slice(0, 10).map(({ name }) => name);

	return images.length > names.length
		? `${names.join(', ')}, …`
		: names.join(', ');
}

/**
 * What an import changes in the galleries themselves.
 *
 * @param {Object}  state       - state of the import.
 * @param {boolean} isInserting - whether it goes into the block editor.
 * @return {Array} notes; `todo` is what is left to do after the import.
 */
function getLayoutNotes({ facts, config }, isInserting) {
	return facts.layouts.flatMap((layout) => {
		const { index } = layout;
		const name = quote(layout.title);
		const isPosts = !['images', 'social-stream'].includes(layout.source);

		return [
			layout.protected && {
				key: `password-${index}`,
				title: sprintf(
					// translators: %s - quoted title of a gallery.
					__('%s arrives without its password', 'visual-portfolio'),
					name
				),
				text: isInserting
					? __(
							'Passwords are not saved in the file. Set a new one before you publish the page.',
							'visual-portfolio'
						)
					: __(
							'Passwords are not saved in the file. The layout is imported as a draft until you set a new one.',
							'visual-portfolio'
						),
				todo: isInserting
					? sprintf(
							// translators: %s - quoted title of a gallery.
							__(
								'Set a password for %s before you publish the page.',
								'visual-portfolio'
							),
							name
						)
					: sprintf(
							// translators: %s - quoted title of a gallery.
							__(
								'Set a password for %s and publish it.',
								'visual-portfolio'
							),
							name
						),
			},
			layout.pro &&
				!facts.isPro && {
					key: `pro-${index}`,
					title: sprintf(
						// translators: %s - quoted title of a gallery.
						__(
							'Some settings of %s need the Pro plugin',
							'visual-portfolio'
						),
						name
					),
					text: __(
						'They are imported too, with their images, and work once Pro is active.',
						'visual-portfolio'
					),
				},
			isPosts && {
				key: `posts-${index}`,
				title: sprintf(
					// translators: %s - quoted title of a gallery.
					__('%s will show content of this site', 'visual-portfolio'),
					name
				),
				text: [
					layout.cleared
						? __(
								'Posts are not part of the file, and the posts, categories and authors it was limited to are cleared.',
								'visual-portfolio'
							)
						: __(
								'Posts are not part of the file.',
								'visual-portfolio'
							),
					layout.custom &&
						__(
							'Its custom query is kept, with any ids of the original site.',
							'visual-portfolio'
						),
				]
					.filter(Boolean)
					.join(' '),
				todo:
					(layout.custom &&
						sprintf(
							// translators: %s - quoted title of a gallery.
							__(
								'Check the custom query of %s.',
								'visual-portfolio'
							),
							name
						)) ||
					(layout.cleared &&
						sprintf(
							// translators: %s - quoted title of a gallery.
							__('Choose what %s shows.', 'visual-portfolio'),
							name
						)),
			},
			'social-stream' === layout.source && {
				key: `social-${index}`,
				title: sprintf(
					// translators: %s - quoted title of a gallery.
					__(
						'%s needs its social feeds connected on this site',
						'visual-portfolio'
					),
					name
				),
				text: __(
					'Accounts are not part of the file.',
					'visual-portfolio'
				),
				todo: sprintf(
					// translators: %s - quoted title of a gallery.
					__('Connect the feeds of %s.', 'visual-portfolio'),
					name
				),
			},
			layout.external > 0 && {
				key: `external-${index}`,
				title: sprintf(
					// translators: %1$s - number of images, %2$s - quoted title of a gallery.
					_n(
						'%1$s image of %2$s stays on another site',
						'%1$s images of %2$s stay on another site',
						layout.external,
						'visual-portfolio'
					),
					layout.external.toLocaleString(),
					name
				),
				text: __(
					'Images added by URL keep loading from there.',
					'visual-portfolio'
				),
			},
			layout.remote &&
				!layout.external && {
					key: `remote-${index}`,
					title: sprintf(
						// translators: %1$s - quoted title of a gallery, %2$s - address of a site.
						__('%1$s still uses files of %2$s', 'visual-portfolio'),
						name,
						getHost(config)
					),
					text: __(
						'Only images of galleries are part of the file. Replace the others in the editor.',
						'visual-portfolio'
					),
				},
			layout.dropped > 0 && {
				key: `dropped-${index}`,
				title: sprintf(
					// translators: %1$s - number of images, %2$s - quoted title of a gallery.
					_n(
						'%1$s image of %2$s is not in the file',
						'%1$s images of %2$s are not in the file',
						layout.dropped,
						'visual-portfolio'
					),
					layout.dropped.toLocaleString(),
					name
				),
				text: __(
					'The export on the original site could not take them.',
					'visual-portfolio'
				),
			},
		]
			.filter(Boolean)
			.map((note) => ({ ...note, index }));
	});
}

/**
 * Minutes an upload still takes, told from what it has uploaded.
 *
 * @param {Object} state - state of the import.
 * @return {number} minutes, 0 while there is little to tell from.
 */
function getMinutesLeft({ images, startedAt, startedWith }) {
	const elapsed = Date.now() - startedAt;
	const uploaded = getSize(pick(images, 'uploaded')) - startedWith;

	if (elapsed < 10000 || uploaded <= 0) {
		return 0;
	}

	const left = getSize(pick(images, 'waiting', 'uploading'));
	const minutes = ((elapsed / uploaded) * left) / 60000;

	return minutes > 1 ? Math.ceil(minutes) : 0;
}

const REFUSALS = {
	archive: () => ({
		title: __('This file cannot be read', 'visual-portfolio'),
		text: __(
			'It is not a ZIP archive, or it is damaged. Download it again from the original site.',
			'visual-portfolio'
		),
	}),
	foreign: (file) => ({
		title: sprintf(
			// translators: %s - file name.
			__('%s does not hold a gallery', 'visual-portfolio'),
			file.name
		),
		text: __(
			'To make a gallery from a ZIP of images, add a Gallery Loop to a page and upload the file there.',
			'visual-portfolio'
		),
	}),
	newer: () => ({
		title: __(
			'This file was made by a newer version of the plugin',
			'visual-portfolio'
		),
		text: __(
			'Update the plugin on this site and choose the file again.',
			'visual-portfolio'
		),
	}),
	rights: (file, { config }) => ({
		title: __('Your account cannot upload files', 'visual-portfolio'),
		text: sprintf(
			// translators: %s - number of images, such as "12 images".
			__(
				'This file brings %s to the Media Library. Ask an administrator to import it.',
				'visual-portfolio'
			),
			countImages(config.media.length)
		),
	}),
	error: (file, { message }) => ({
		title: sprintf(
			// translators: %s - file name.
			__('%s was not checked', 'visual-portfolio'),
			file.name
		),
		text: message,
	}),
};

/**
 * Import of one archive: what it brings, the upload, and what came of it.
 *
 * @param {Object}   props             - component props.
 * @param {File}     props.file        - archive.
 * @param {Function} props.finish      - makes the gallery, see `createImport()`.
 * @param {boolean}  props.isInserting - whether it goes into the block editor.
 * @param {Function} props.onClose     - close the dialog.
 * @return {Element} component.
 */
export default function ImportDialog({
	file,
	finish,
	isInserting = false,
	onClose,
}) {
	const [transfer] = useState(() => createImport(file, finish));
	const state = useSyncExternalStore(transfer.subscribe, transfer.getState);
	const { step, config, facts, images } = state;
	const content = useStepFocus(step);
	const layouts = facts?.layouts || [];
	const name =
		1 === layouts.length
			? quote(layouts[0].title)
			: sprintf(
					// translators: %d - number of layouts.
					_n(
						'%d layout',
						'%d layouts',
						layouts.length,
						'visual-portfolio'
					),
					layouts.length
				);
	const uploaded = pick(images, 'uploaded');
	const failed = pick(images, 'failed');
	const left = pick(images, 'waiting', 'uploading');
	const reused = pick(images, 'reused');
	const isLocked = [
		'upload',
		'stopping',
		'offline',
		'failed',
		'create',
	].includes(step);

	const button = (label, variant, onClick) => (
		<Button
			key={label}
			__next40pxDefaultSize
			variant={variant}
			onClick={onClick}
		>
			{label}
		</Button>
	);
	const stop = button(
		__('Stop', 'visual-portfolio'),
		'tertiary',
		transfer.stop
	);

	let title = file.name;
	let body = <Spinner />;
	let actions = [
		button(__('Cancel', 'visual-portfolio'), 'tertiary', onClose),
	];

	if ('refused' === step) {
		const refusal = REFUSALS[state.reason](file, state);

		title = refusal.title;
		body = <Text>{refusal.text}</Text>;
		actions = [button(__('Close', 'visual-portfolio'), 'primary', onClose)];
	} else if ('check' === step) {
		const links = layouts.reduce((sum, layout) => sum + layout.links, 0);
		const host = getHost(config);

		title = sprintf(
			// translators: %s - quoted title of a gallery, or "3 layouts".
			__('Import %s?', 'visual-portfolio'),
			name
		);
		body = (
			<>
				{images.length > 0 && (
					<Thumbs images={images} getFile={transfer.getFile} />
				)}
				<Text>
					{[
						layouts.length > 1 &&
							`${layouts.map((layout) => quote(layout.title)).join(', ')}.`,
						host &&
							sprintf(
								// translators: %s - address of a site.
								__('From %s.', 'visual-portfolio'),
								host
							),
						left.length > 0 &&
							sprintf(
								// translators: %1$s - number of images, such as "12 images", %2$s - size, such as "96 MB".
								__('%1$s to upload, %2$s.', 'visual-portfolio'),
								countImages(left.length),
								formatBytes(getSize(left))
							),
						reused.length > 0 &&
							sprintf(
								// translators: %s - number of images.
								_n(
									'%s image is already in the Media Library.',
									'%s images are already in the Media Library.',
									reused.length,
									'visual-portfolio'
								),
								reused.length.toLocaleString()
							),
					]
						.filter(Boolean)
						.join(' ')}
				</Text>
				{links > 0 && (
					<CheckboxControl
						__nextHasNoMarginBottom
						label={sprintf(
							// translators: %s - address of a site.
							__(
								'Change links to %s to this site',
								'visual-portfolio'
							),
							host
						)}
						help={sprintf(
							// translators: %s - number of links.
							_n(
								'%s link leads to a page of the original site.',
								'%s links lead to pages of the original site.',
								links,
								'visual-portfolio'
							),
							links.toLocaleString()
						)}
						checked={state.replaceLinks}
						onChange={transfer.setReplaceLinks}
					/>
				)}
				<Notes
					items={[
						...getBlockedNotes(pick(images, 'blocked'), facts),
						...getLayoutNotes(state, isInserting),
					]}
				/>
			</>
		);
		actions = [
			button(__('Cancel', 'visual-portfolio'), 'tertiary', onClose),
			button(__('Import', 'visual-portfolio'), 'primary', transfer.run),
		];
	} else if (['upload', 'stopping', 'offline', 'create'].includes(step)) {
		const total = uploaded.length + failed.length + left.length;
		const finished = uploaded.length;
		const minutes = 'upload' === step ? getMinutesLeft(state) : 0;
		let hint = __(
			'Keep this page open. The gallery is created once every image is in.',
			'visual-portfolio'
		);

		if ('offline' === step) {
			hint = __(
				'The connection was lost. Uploaded images are kept.',
				'visual-portfolio'
			);
		} else if ('stopping' === step) {
			hint = __(
				'Stopping once the images on their way are in.',
				'visual-portfolio'
			);
		}

		title = sprintf(
			// translators: %s - quoted title of a gallery, or "3 layouts".
			__('Importing %s', 'visual-portfolio'),
			name
		);
		body = (
			<>
				<ProgressBar
					className="vpf-transfer-bar"
					value={
						'create' === step || !total
							? undefined
							: (finished / total) * 100
					}
				/>
				<Text>
					{'create' === step
						? __('Creating the gallery…', 'visual-portfolio')
						: [
								sprintf(
									// translators: %1$s - images uploaded, %2$s - images in all, such as "12 images".
									__('%1$s of %2$s', 'visual-portfolio'),
									finished.toLocaleString(),
									countImages(total)
								),
								minutes > 0 &&
									sprintf(
										// translators: %s - number of minutes.
										_n(
											'about %s minute left',
											'about %s minutes left',
											minutes,
											'visual-portfolio'
										),
										minutes.toLocaleString()
									),
							]
								.filter(Boolean)
								.join(' · ')}
				</Text>
				<Text variant="muted">{hint}</Text>
			</>
		);
		actions = ['create', 'stopping'].includes(step) ? [] : [stop];

		if ('offline' === step) {
			actions.push(
				button(
					__('Continue', 'visual-portfolio'),
					'primary',
					transfer.run
				)
			);
		}
	} else if ('failed' === step) {
		const canRetry = failed.some((image) => image.canRetry);

		title = sprintf(
			// translators: %s - number of images.
			_n(
				'%s image was not uploaded',
				'%s images were not uploaded',
				failed.length,
				'visual-portfolio'
			),
			failed.length.toLocaleString()
		);
		body = (
			<>
				<Text>
					{[
						uploaded.length + reused.length > 0 &&
							__(
								'The other images are in the Media Library.',
								'visual-portfolio'
							),
						sprintf(
							// translators: %s - quoted title of a gallery, or "3 layouts".
							__('Not created yet: %s.', 'visual-portfolio'),
							name
						),
					]
						.filter(Boolean)
						.join(' ')}
				</Text>
				<Notes
					items={failed.map((image) => ({
						key: image.id,
						title: image.name,
						text: image.message,
					}))}
				/>
			</>
		);
		actions = [
			stop,
			button(
				_n(
					'Import without it',
					'Import without them',
					failed.length,
					'visual-portfolio'
				),
				canRetry ? 'secondary' : 'primary',
				transfer.skipFailed
			),
		];

		if (canRetry) {
			actions.push(
				button(
					__('Retry', 'visual-portfolio'),
					'primary',
					transfer.retry
				)
			);
		}
	} else if ('stopped' === step) {
		title = __('Import stopped', 'visual-portfolio');
		body = (
			<Text>
				{[
					sprintf(
						// translators: %s - quoted title of a gallery, or "3 layouts".
						__('Not created: %s.', 'visual-portfolio'),
						name
					),
					uploaded.length > 0 &&
						sprintf(
							// translators: %s - number of images.
							_n(
								'%s uploaded image stays in the Media Library.',
								'%s uploaded images stay in the Media Library.',
								uploaded.length,
								'visual-portfolio'
							),
							uploaded.length.toLocaleString()
						),
					__(
						'Choose the same file again to continue from there.',
						'visual-portfolio'
					),
				]
					.filter(Boolean)
					.join(' ')}
			</Text>
		);
		actions = [
			button(__('Close', 'visual-portfolio'), 'tertiary', onClose),
			button(__('Continue', 'visual-portfolio'), 'primary', transfer.run),
		];
	} else if ('unfinished' === step) {
		title = sprintf(
			// translators: %s - quoted title of a gallery, or "3 layouts".
			__('%s could not be created', 'visual-portfolio'),
			name
		);
		body = (
			<Text>
				{[
					state.message,
					uploaded.length + reused.length > 0 &&
						__(
							'Its images are in the Media Library.',
							'visual-portfolio'
						),
				]
					.filter(Boolean)
					.join(' ')}
			</Text>
		);
		actions = [
			button(__('Close', 'visual-portfolio'), 'tertiary', onClose),
			button(__('Retry', 'visual-portfolio'), 'primary', transfer.retry),
		];
	} else if ('done' === step) {
		const refused = state.result?.failed || [];
		const isAll = !refused.length;
		const lost = pick(images, 'failed', 'blocked');
		const todo = getLayoutNotes(state, isInserting).filter(
			({ todo, index }) =>
				todo && !refused.some((layout) => layout.index === index)
		);

		title = isAll
			? sprintf(
					// translators: %s - quoted title of a gallery, or "3 layouts".
					_n(
						'%s is imported',
						'%s are imported',
						layouts.length,
						'visual-portfolio'
					),
					name
				)
			: sprintf(
					// translators: %d - number of layouts.
					_n(
						'%d layout was not imported',
						'%d layouts were not imported',
						refused.length,
						'visual-portfolio'
					),
					refused.length
				);
		body = (
			<>
				<Notes
					items={refused.map((layout, index) => ({
						key: index,
						title: quote(layout.title),
						text: layout.message,
					}))}
				/>
				{uploaded.length + reused.length > 0 && (
					<Text>
						{[
							uploaded.length > 0 &&
								sprintf(
									// translators: %s - number of images.
									_n(
										'%s image uploaded.',
										'%s images uploaded.',
										uploaded.length,
										'visual-portfolio'
									),
									uploaded.length.toLocaleString()
								),
							reused.length > 0 &&
								sprintf(
									// translators: %s - number of images.
									_n(
										'%s image was already here.',
										'%s images were already here.',
										reused.length,
										'visual-portfolio'
									),
									reused.length.toLocaleString()
								),
						]
							.filter(Boolean)
							.join(' ')}
					</Text>
				)}
				{lost.length > 0 && (
					<Text>
						{sprintf(
							// translators: %s - file names.
							__('Left out: %s.', 'visual-portfolio'),
							getNames(lost)
						)}
					</Text>
				)}
				{todo.length > 0 && (
					<div>
						<Text weight={600}>
							{__('Left to do', 'visual-portfolio')}
						</Text>
						<ul className="vpf-transfer-todo">
							{todo.map((note) => (
								<li key={note.key}>{note.todo}</li>
							))}
						</ul>
					</div>
				)}
			</>
		);
		actions = [button(__('Done', 'visual-portfolio'), 'primary', onClose)];
	}

	return (
		<Modal
			title={title}
			size="medium"
			className="vpf-transfer-modal"
			isDismissible={!isLocked}
			// A stray click must not end an upload.
			shouldCloseOnClickOutside={false}
			shouldCloseOnEsc={!isLocked}
			onRequestClose={onClose}
		>
			<div ref={content} tabIndex={-1} className="vpf-transfer-content">
				<VStack spacing={4}>{body}</VStack>
			</div>
			{actions.length > 0 && (
				<HStack justify="flex-end" wrap className="vpf-transfer-footer">
					{actions}
				</HStack>
			)}
		</Modal>
	);
}
