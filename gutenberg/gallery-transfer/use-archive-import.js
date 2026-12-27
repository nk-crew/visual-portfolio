import { store as blockEditorStore } from '@wordpress/block-editor';
import { parse } from '@wordpress/blocks';
import {
	Button,
	__experimentalHStack as HStack,
	Modal,
	__experimentalText as Text,
	__experimentalVStack as VStack,
} from '@wordpress/components';
import { useRegistry } from '@wordpress/data';
import { useRef, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import { isZipFile, prepareImport, readArchive } from './import';
import ImportDialog from './import-dialog';

const LOOP = 'visual-portfolio/loop';

/**
 * The gallery an empty loop can become, null when the archive holds more than
 * that or none of blocks.
 *
 * @param {Object} config - the archive's description.
 * @return {Object|null} layout.
 */
function getGallery({ layouts }) {
	return 1 === layouts.length && 'blocks' === layouts[0]?.kind
		? layouts[0]
		: null;
}

/**
 * The files an empty loop is given, with a question before an exported
 * gallery: the gallery itself, or its images alone.
 *
 * @param {string} clientId      - loop client id.
 * @param {Object} galleryImport - from `useGalleryImport()`.
 * @return {Object} `{ galleryImport, dialog }`, the import to use in its place.
 */
export default function useArchiveImport(clientId, galleryImport) {
	const registry = useRegistry();
	const [archive, setArchive] = useState(null);
	const [isImporting, setIsImporting] = useState(false);
	const blocks = useRef(null);

	const importFiles = async (fileList) => {
		// The input is emptied while the archive is read.
		const files = Array.from(fileList || []);

		if (1 === files.length && isZipFile(files[0])) {
			try {
				const read = await readArchive(files[0]);

				if (read) {
					setArchive({ ...read, file: files[0] });
					return;
				}
			} catch {
				// The import of images says what is wrong with the file.
			}
		}

		galleryImport.importFiles(files);
	};

	const importEntries = (entries) => {
		if (1 === entries.length && entries[0].isFile) {
			entries[0].file(
				(file) => importFiles([file]),
				() => galleryImport.importEntries(entries)
			);
		} else {
			galleryImport.importEntries(entries);
		}
	};

	const close = () => {
		setIsImporting(false);
		setArchive(null);

		if (!blocks.current) {
			return;
		}

		const { getBlockAttributes } = registry.select(blockEditorStore);
		const { replaceBlocks, replaceInnerBlocks, updateBlockAttributes } =
			registry.dispatch(blockEditorStore);
		const loop = blocks.current.find(({ name }) => LOOP === name);

		if (!loop || blocks.current.length > 1) {
			replaceBlocks(clientId, blocks.current);
			return;
		}

		// In place, since a Saved Layout does not let its block be replaced.
		registry.batch(() => {
			updateBlockAttributes(clientId, {
				...loop.attributes,
				block_id: getBlockAttributes(clientId)?.block_id,
				queryId: getBlockAttributes(clientId)?.queryId,
			});
			replaceInnerBlocks(clientId, loop.innerBlocks);
		});
	};

	const addImages = () => {
		setArchive(null);
		galleryImport.importItems(
			archive.config.media
				.filter(
					({ id, isExtra }) => !isExtra && archive.entries.get(id)
				)
				.map(({ id, name, path, type }) => ({
					...archive.entries.get(id),
					name,
					path,
					type,
				}))
		);
	};

	let dialog = null;

	if (isImporting) {
		dialog = (
			<ImportDialog
				isInserting
				file={archive.file}
				finish={async (config, media, replaceLinks) => {
					const { layouts } = await prepareImport(
						config,
						media,
						replaceLinks
					);

					blocks.current = parse(layouts[0].content);
				}}
				onClose={close}
			/>
		);
	} else if (archive) {
		const gallery = getGallery(archive.config);
		const count = archive.config.media.filter(
			({ isExtra }) => !isExtra
		).length;

		dialog = (
			<Modal
				title={sprintf(
					// translators: %s - file name.
					__('%s holds a gallery', 'visual-portfolio'),
					archive.file.name
				)}
				size="medium"
				className="vpf-transfer-modal"
				onRequestClose={() => setArchive(null)}
			>
				<VStack spacing={6}>
					<Text>
						{gallery &&
							0 === count &&
							sprintf(
								// translators: %s - title of a gallery.
								__(
									'Import “%s” with its layout and settings.',
									'visual-portfolio'
								),
								gallery.title
							)}
						{gallery &&
							count > 0 &&
							sprintf(
								// translators: %1$s - title of a gallery, %2$s - number of images.
								_n(
									'Import “%1$s” with its layout, order and captions, or take only its %2$s image.',
									'Import “%1$s” with its layout, order and captions, or take only its %2$s images.',
									count,
									'visual-portfolio'
								),
								gallery.title,
								count.toLocaleString()
							)}
						{!gallery &&
							__(
								'It was made of several Saved Layouts or of a legacy one. Import it on the Saved Layouts screen, or take only its images.',
								'visual-portfolio'
							)}
					</Text>
					<HStack justify="flex-end" wrap>
						{count > 0 && (
							<Button
								__next40pxDefaultSize
								variant={gallery ? 'tertiary' : 'primary'}
								onClick={addImages}
							>
								{__('Add images only', 'visual-portfolio')}
							</Button>
						)}
						{gallery && (
							<Button
								__next40pxDefaultSize
								variant="primary"
								onClick={() => setIsImporting(true)}
							>
								{__('Import gallery', 'visual-portfolio')}
							</Button>
						)}
					</HStack>
				</VStack>
			</Modal>
		);
	}

	return {
		galleryImport: { ...galleryImport, importFiles, importEntries },
		dialog,
	};
}
