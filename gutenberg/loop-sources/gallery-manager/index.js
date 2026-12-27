import './style.scss';

import {
	closestCenter,
	DndContext,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from '@dnd-kit/core';
import {
	arrayMove,
	rectSortingStrategy,
	SortableContext,
	sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { MediaPlaceholder } from '@wordpress/block-editor';
import { Button } from '@wordpress/components';
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import { link, plus } from '@wordpress/icons';

import { usePreviewUrls } from '../../utils/use-preview-urls';
import AddImages from '../add-images';
import {
	ImportProgress,
	useDropImport,
	useGalleryImport,
} from '../gallery-import';
import { isActive } from '../gallery-import/queue';
import GalleryImage from './gallery-image';
import ImageSettingsModal from './image-settings-modal';
import GalleryOrganizer from './organizer';
import {
	ALLOWED_MEDIA_TYPES,
	getImageKey,
	getUsedCategories,
	mergeSelection,
} from './prepare-images';

/**
 * Spoken feedback of the drag and drop, in the user's language.
 *
 * `@dnd-kit` ships announcements of its own, but they are untranslated and talk
 * about "sortable items" rather than images.
 *
 * @param {Array} ids - sortable ids, in gallery order.
 * @return {Object} `accessibility` prop of the `DndContext`.
 */
function useAccessibility(ids) {
	// Read on announcement rather than on render - the order it describes is
	// the one the drag ended with.
	const idsRef = useRef(ids);
	idsRef.current = ids;

	return useMemo(() => {
		const positionOf = (id) => idsRef.current.indexOf(id) + 1;

		return {
			screenReaderInstructions: {
				draggable: __(
					'To reorder an image, press Space or Enter, move it with the arrow keys, then press Space or Enter again. Press Escape to cancel.',
					'visual-portfolio'
				),
			},
			announcements: {
				onDragStart: ({ active }) =>
					sprintf(
						// translators: %d: position of the image in the gallery.
						__('Picked up image %d.', 'visual-portfolio'),
						positionOf(active.id)
					),
				onDragOver: ({ over }) =>
					over
						? sprintf(
								// translators: %d: position the image would move to.
								__(
									'Image moved to position %d.',
									'visual-portfolio'
								),
								positionOf(over.id)
							)
						: undefined,
				onDragEnd: ({ over }) =>
					over
						? sprintf(
								// translators: %d: final position of the image.
								__(
									'Image dropped at position %d.',
									'visual-portfolio'
								),
								positionOf(over.id)
							)
						: __('Image dropped.', 'visual-portfolio'),
				onDragCancel: () =>
					__('Reordering cancelled.', 'visual-portfolio'),
			},
		};
	}, []);
}

function isFile(item) {
	return 'function' === typeof item?.arrayBuffer;
}

/**
 * The gallery of the images source: add, reorder and edit images.
 *
 * @param {Object}   props           - component props.
 * @param {Array}    props.images    - gallery images.
 * @param {Function} props.onChange  - called with the whole new gallery.
 * @param {string}   props.clientId  - loop client id.
 * @return {Element} component.
 */
export default function GalleryManager({ images, onChange, clientId }) {
	const [editingIndex, setEditingIndex] = useState(null);
	const [isOrganizing, setIsOrganizing] = useState(false);

	// The callbacks below are handed to memoised tiles, so they have to survive
	// a re-render - which they only can by reading the gallery when they run.
	const imagesRef = useRef(images);
	imagesRef.current = images;

	const previewUrls = usePreviewUrls(images);
	const ids = useMemo(() => images.map(getImageKey), [images]);
	const accessibility = useAccessibility(ids);

	// What the media frame shows as selected: the images of the library.
	const attachmentIds = useMemo(
		() => images.filter((image) => image.id).map((image) => image.id),
		[images]
	);

	const categorySuggestions = useMemo(
		() => getUsedCategories(images),
		[images]
	);

	const sensors = useSensors(
		// Without a threshold every click on a thumbnail starts a drag.
		useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		})
	);

	const removeImage = useCallback(
		(index) => {
			const rest = imagesRef.current.filter(
				(image, current) => current !== index
			);

			onChange(rest);
			setEditingIndex((editing) =>
				null === editing || !rest.length
					? null
					: Math.min(editing, rest.length - 1)
			);
		},
		[onChange]
	);

	const updateImage = useCallback(
		(index, values) =>
			onChange(
				imagesRef.current.map((image, current) =>
					current === index ? { ...image, ...values } : image
				)
			),
		[onChange]
	);

	const onDragEnd = ({ active, over }) => {
		if (!over || active.id === over.id) {
			return;
		}

		const from = images.findIndex(
			(image) => getImageKey(image) === active.id
		);
		const to = images.findIndex((image) => getImageKey(image) === over.id);

		if (-1 !== from && -1 !== to) {
			onChange(arrayMove(images, from, to));
		}
	};

	const galleryImport = useGalleryImport(clientId);
	const drop = useDropImport(galleryImport);

	const onSelectMedia = (selection) =>
		onChange(mergeSelection(selection, imagesRef.current));

	const addImages = (
		<AddImages
			clientId={clientId}
			galleryImport={galleryImport}
			lead="library"
			buttonProps={{
				className: 'vpf-component-media-picker-button',
			}}
			icon={galleryImport.canUpload ? plus : link}
			menuPlacement="bottom-end"
			selectedIds={attachmentIds}
			onSelectMedia={onSelectMedia}
			onAddUrl={(image) => {
				// An address the gallery already holds is not added twice: it is
				// what tells the image apart from the others.
				if (
					!imagesRef.current.some(
						({ imgUrl }) => imgUrl === image.imgUrl
					)
				) {
					onChange([...imagesRef.current, image]);
				}
			}}
		/>
	);

	// Removing every image in the window also removes the button that opened it,
	// which is where the focus would return.
	const rootRef = useRef();
	const wasOrganizing = useRef(false);

	useEffect(() => {
		const { activeElement } = document;

		if (
			wasOrganizing.current &&
			!isOrganizing &&
			(!activeElement || activeElement === document.body)
		) {
			rootRef.current.querySelector('button')?.focus();
		}

		wasOrganizing.current = isOrganizing;
	}, [isOrganizing]);

	// Keyed, as removing every image in the window must not close it: its Undo
	// is the way back.
	const organizer = isOrganizing ? (
		<GalleryOrganizer
			key="organizer"
			clientId={clientId}
			previewUrls={previewUrls}
			isImporting={isActive(galleryImport.state)}
			onClose={() => setIsOrganizing(false)}
		/>
	) : null;

	if (!images.length) {
		return (
			<>
				<div
					ref={rootRef}
					className="vpf-gallery-manager__empty"
					onDropCapture={drop.onDropCapture}
				>
					{addImages}
					{galleryImport.canUpload ? (
						<>
							<p className="vpf-gallery-manager__hint">
								{__(
									'or drop images, a folder or a ZIP here',
									'visual-portfolio'
								)}
							</p>
							{/* Core's drop area alone. It also takes an image
							dragged from the inserter. */}
							<MediaPlaceholder
								disableMediaButtons
								allowedTypes={ALLOWED_MEDIA_TYPES}
								multiple
								handleUpload={false}
								onSelect={(selection) =>
									Array.from(selection).some(isFile)
										? drop.onFilesDrop(selection)
										: onSelectMedia(selection)
								}
							/>
						</>
					) : null}
				</div>
				<ImportProgress galleryImport={galleryImport} />
				{organizer}
			</>
		);
	}

	const editing = null === editingIndex ? null : images[editingIndex] || null;

	return (
		<>
			<div className="vpf-gallery-manager" ref={rootRef}>
				<div className="vpf-gallery-manager__head">
					<span className="vpf-gallery-manager__count">
						{sprintf(
							// translators: %d: number of images in the gallery.
							_n(
								'%d image',
								'%d images',
								images.length,
								'visual-portfolio'
							),
							images.length
						)}
					</span>
					{images.length > 1 ? (
						<Button
							variant="link"
							onClick={() => setIsOrganizing(true)}
						>
							{__('Organize', 'visual-portfolio')}
						</Button>
					) : null}
				</div>

				<DndContext
					sensors={sensors}
					collisionDetection={closestCenter}
					accessibility={accessibility}
					onDragEnd={onDragEnd}
				>
					<SortableContext items={ids} strategy={rectSortingStrategy}>
						<div className="vpf-gallery-manager__grid">
							{images.map((image, index) => (
								<GalleryImage
									key={getImageKey(image)}
									image={image}
									index={index}
									previewUrl={previewUrls[getImageKey(image)]}
									onEdit={setEditingIndex}
									onRemove={removeImage}
								/>
							))}

							<div className="vpf-gallery-manager__actions">
								{addImages}
							</div>
						</div>
					</SortableContext>
				</DndContext>

				<ImportProgress galleryImport={galleryImport} />

				{editing ? (
					<ImageSettingsModal
						image={editing}
						index={editingIndex}
						total={images.length}
						previewUrl={previewUrls[getImageKey(editing)]}
						categorySuggestions={categorySuggestions}
						allowedTypes={ALLOWED_MEDIA_TYPES}
						clientId={clientId}
						onChange={(values) => updateImage(editingIndex, values)}
						onNavigate={setEditingIndex}
						onRemove={() => removeImage(editingIndex)}
						onClose={() => setEditingIndex(null)}
					/>
				) : null}
			</div>
			{organizer}
		</>
	);
}
