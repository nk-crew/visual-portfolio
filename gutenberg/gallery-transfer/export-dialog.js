import './style.scss';

import {
	Button,
	__experimentalHStack as HStack,
	Modal,
	ProgressBar,
	RadioControl,
	Spinner,
	__experimentalText as Text,
	__experimentalToggleGroupControl as ToggleGroupControl,
	__experimentalToggleGroupControlOption as ToggleGroupControlOption,
	__experimentalVStack as VStack,
} from '@wordpress/components';
import { useEffect, useRef, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import {
	downloadImages,
	fetchExport,
	getFileName,
	packExport,
	saveFile,
} from './export';
import { formatBytes, Notes, useStepFocus } from './parts';

/**
 * What an image weighs in the file, as far as the server knows.
 *
 * @param {Array}  media - images of the export.
 * @param {string} size  - `original` or `web`.
 * @return {number} bytes.
 */
function getTotal(media, size) {
	return media.reduce((sum, { sizes }) => sum + (sizes[size] || 0), 0);
}

/**
 * Export of galleries: what goes into the file, then the images being packed.
 *
 * @param {Object}   props         - component props.
 * @param {Object}   props.source  - what to export, see `fetchExport()`.
 * @param {string[]} props.titles  - titles of the galleries.
 * @param {Function} props.onDone  - called with the name of the saved file.
 * @param {Function} props.onClose - close the dialog.
 * @return {Element} component.
 */
export default function ExportDialog({ source, titles, onDone, onClose }) {
	const [data, setData] = useState(null);
	const [error, setError] = useState('');
	const [kind, setKind] = useState('zip');
	const [size, setSize] = useState('original');
	const [progress, setProgress] = useState(null);
	const [failed, setFailed] = useState([]);
	const [isSaving, setIsSaving] = useState(false);
	const files = useRef(new Map());
	const controller = useRef();
	const media = data?.media || [];
	const isZip = 'zip' === kind;
	const name =
		1 === titles.length
			? sprintf(
					// translators: %s - title of a gallery.
					__('“%s”', 'visual-portfolio'),
					titles[0]
				)
			: sprintf(
					// translators: %d - number of layouts.
					_n(
						'%d layout',
						'%d layouts',
						titles.length,
						'visual-portfolio'
					),
					titles.length
				);

	useEffect(() => {
		let isOpen = true;

		fetchExport(source, true)
			.then((result) => isOpen && setData(result))
			.catch((failure) => isOpen && setError(failure.message));

		return () => {
			isOpen = false;
			controller.current?.abort();
		};
		// One dialog exports one thing.
	}, []);

	const save = async () => {
		setIsSaving(true);

		try {
			const fileName = getFileName(titles, isZip ? 'zip' : 'json');

			if (isZip) {
				saveFile(await packExport(data, files.current), fileName);
			} else {
				const settings = await fetchExport(source, false);

				saveFile(
					new Blob([JSON.stringify(settings, null, '\t')], {
						type: 'application/json',
					}),
					fileName
				);
			}

			onDone(fileName);
		} catch (failure) {
			setIsSaving(false);
			setProgress(null);
			setError(failure.message);
		}
	};

	const pack = async () => {
		setError('');

		if (!isZip || !media.length) {
			save();
			return;
		}

		controller.current = new AbortController();
		setFailed([]);
		setProgress(files.current.size);

		const { signal } = controller.current;
		const missing = await downloadImages(
			media,
			size,
			files.current,
			signal,
			(count) => !signal.aborted && setProgress(count)
		);

		if (signal.aborted) {
			return;
		}

		if (missing.length) {
			setFailed(missing);
		} else {
			save();
		}
	};

	const isPacking = null !== progress;
	const content = useStepFocus(
		failed.length ? 'failed' : `${isPacking}-${!!data}`
	);
	const cancel = (
		<Button __next40pxDefaultSize variant="tertiary" onClick={onClose}>
			{__('Cancel', 'visual-portfolio')}
		</Button>
	);
	let body;
	let actions;

	if (failed.length) {
		body = (
			<>
				<Text>
					{files.current.size > 0
						? __(
								'The site did not hand over these files. The others are ready.',
								'visual-portfolio'
							)
						: __(
								'The site did not hand over these files.',
								'visual-portfolio'
							)}
				</Text>
				<Notes
					items={failed.map((item) => ({
						key: item.id,
						title: item.name,
					}))}
				/>
			</>
		);
		actions = (
			<>
				{cancel}
				{files.current.size > 0 && (
					<Button
						__next40pxDefaultSize
						variant="secondary"
						onClick={() => {
							setFailed([]);
							save();
						}}
					>
						{_n(
							'Export without it',
							'Export without them',
							failed.length,
							'visual-portfolio'
						)}
					</Button>
				)}
				<Button __next40pxDefaultSize variant="primary" onClick={pack}>
					{__('Retry', 'visual-portfolio')}
				</Button>
			</>
		);
	} else if (isPacking) {
		body = (
			<>
				<ProgressBar
					className="vpf-transfer-bar"
					value={(progress / media.length) * 100}
				/>
				<Text>
					{sprintf(
						// translators: %1$s - images done, %2$s - images in all.
						_n(
							'%1$s of %2$s image packed',
							'%1$s of %2$s images packed',
							media.length,
							'visual-portfolio'
						),
						progress.toLocaleString(),
						media.length.toLocaleString()
					)}
				</Text>
			</>
		);
		actions = cancel;
	} else if (!data) {
		body = error ? <Text>{error}</Text> : <Spinner />;
		actions = cancel;
	} else {
		body = (
			<>
				<RadioControl
					label={__('What to export', 'visual-portfolio')}
					selected={kind}
					options={[
						{
							value: 'zip',
							label: __(
								'Settings and images (ZIP)',
								'visual-portfolio'
							),
							description: __(
								'For any site with this plugin.',
								'visual-portfolio'
							),
						},
						{
							value: 'json',
							label: __(
								'Settings only (JSON)',
								'visual-portfolio'
							),
							description: __(
								'For a site that already has these images.',
								'visual-portfolio'
							),
						},
					]}
					onChange={setKind}
				/>
				{isZip && !media.length && (
					<Text>
						{__(
							'There are no images of the Media Library in it, so the file carries its settings.',
							'visual-portfolio'
						)}
					</Text>
				)}
				{isZip && media.length > 0 && (
					<ToggleGroupControl
						__next40pxDefaultSize
						__nextHasNoMarginBottom
						isBlock
						label={__('Image files', 'visual-portfolio')}
						value={size}
						onChange={(value) => {
							files.current.clear();
							setSize(value);
						}}
						help={sprintf(
							// translators: %1$s - number of images, %2$s - size, such as "96 MB".
							_n(
								'%1$s image, about %2$s.',
								'%1$s images, about %2$s.',
								media.length,
								'visual-portfolio'
							),
							media.length.toLocaleString(),
							formatBytes(getTotal(media, size))
						)}
					>
						<ToggleGroupControlOption
							value="original"
							label={__('Original', 'visual-portfolio')}
						/>
						<ToggleGroupControlOption
							value="web"
							label={__('Up to 2560 px', 'visual-portfolio')}
						/>
					</ToggleGroupControl>
				)}
				{isZip && data.missing.length > 0 && (
					<Notes
						items={[
							{
								key: 'missing',
								title: sprintf(
									// translators: %d - number of images.
									_n(
										'%d image is left out',
										'%d images are left out',
										data.missing.length,
										'visual-portfolio'
									),
									data.missing.length
								),
								text: sprintf(
									// translators: %s - file names.
									__(
										'Missing on this site, or closed to your account: %s.',
										'visual-portfolio'
									),
									data.missing.join(', ')
								),
							},
						]}
					/>
				)}
				{error && <Text>{error}</Text>}
			</>
		);
		actions = (
			<>
				{cancel}
				<Button
					__next40pxDefaultSize
					variant="primary"
					isBusy={isSaving}
					disabled={isSaving}
					accessibleWhenDisabled
					onClick={pack}
				>
					{__('Export', 'visual-portfolio')}
				</Button>
			</>
		);
	}

	const title = sprintf(
		isPacking && !failed.length
			? // translators: %s - quoted title of a gallery, or "3 layouts".
				__('Exporting %s', 'visual-portfolio')
			: // translators: %s - quoted title of a gallery, or "3 layouts".
				__('Export %s', 'visual-portfolio'),
		name
	);

	return (
		<Modal
			title={
				failed.length
					? sprintf(
							// translators: %d - number of images.
							_n(
								'%d image was not packed',
								'%d images were not packed',
								failed.length,
								'visual-portfolio'
							),
							failed.length
						)
					: title
			}
			size="medium"
			className="vpf-transfer-modal"
			isDismissible={!isPacking}
			shouldCloseOnClickOutside={!isPacking}
			shouldCloseOnEsc={!isPacking}
			onRequestClose={onClose}
		>
			<div ref={content} tabIndex={-1} className="vpf-transfer-content">
				<VStack spacing={5}>{body}</VStack>
			</div>
			<HStack justify="flex-end" wrap className="vpf-transfer-footer">
				{actions}
			</HStack>
		</Modal>
	);
}
