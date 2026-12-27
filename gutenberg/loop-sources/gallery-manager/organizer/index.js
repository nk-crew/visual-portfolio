import './style.scss';

import { speak } from '@wordpress/a11y';
import {
	Button,
	CheckboxControl,
	Modal,
	Notice,
	SelectControl,
} from '@wordpress/components';
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import {
	chevronDown,
	chevronUp,
	redo as redoIcon,
	undo as undoIcon,
} from '@wordpress/icons';
import classnames from 'classnames/dedupe';

import {
	isImporting as getIsImporting,
	subscribe,
} from '../../gallery-import/queue';
import { ORDER_BY_OPTIONS } from '../order-by-options';
import Categories from './categories';
import {
	countCategories,
	getEntryKey,
	moveImages,
	setCategory,
} from './changes';
import ImageGrid from './image-grid';
import { useGalleryChanges } from './use-gallery-changes';
import {
	FILTER_ALL,
	FILTER_NO_CATEGORY,
	FILTER_SELECTED,
	getCategoryFilter,
	useSelection,
} from './use-selection';

function SelectAll({ selection }) {
	const { visible, selected, selectAll } = selection;
	const isAll = visible.length > 0 && selected.size === visible.length;
	let label = __('Select all', 'visual-portfolio');
	let action = __('Select all images shown', 'visual-portfolio');

	if (selected.size) {
		label = sprintf(
			// translators: %d: number of selected images.
			__('%d selected', 'visual-portfolio'),
			selected.size
		);
		action = `${label}. ${
			isAll ? __('Clear selection', 'visual-portfolio') : action
		}`;
	}

	return (
		<CheckboxControl
			className="vpf-gallery-organizer__select-all"
			__nextHasNoMarginBottom
			label={label}
			aria-label={action}
			checked={isAll}
			indeterminate={selected.size > 0 && !isAll}
			onChange={() => selectAll(!isAll)}
		/>
	);
}

function Filter({ images, selection }) {
	const { filter, setFilter, selected } = selection;
	const counts = useMemo(() => countCategories(images), [images]);

	if (!counts.size && FILTER_ALL === filter) {
		return null;
	}

	const withCount = (value, label, count) => ({
		value,
		label: sprintf(
			// translators: %1$s: which images are shown, such as a category, %2$d: how many there are.
			__('%1$s (%2$d)', 'visual-portfolio'),
			label,
			count
		),
	});

	return (
		<SelectControl
			__next40pxDefaultSize
			__nextHasNoMarginBottom
			className="vpf-gallery-organizer__filter"
			label={__('Show', 'visual-portfolio')}
			hideLabelFromVision
			value={filter}
			options={[
				withCount(
					FILTER_ALL,
					__('All images', 'visual-portfolio'),
					images.length
				),
				...(selected.size || FILTER_SELECTED === filter
					? [
							withCount(
								FILTER_SELECTED,
								__('Selected', 'visual-portfolio'),
								selected.size
							),
						]
					: []),
				withCount(
					FILTER_NO_CATEGORY,
					__('No category', 'visual-portfolio'),
					images.filter((image) => !image.categories?.length).length
				),
				...[...counts].map(([name, count]) =>
					withCount(getCategoryFilter(name), name, count)
				),
			]}
			onChange={setFilter}
		/>
	);
}

/**
 * Says that the page does not follow the order set in the window.
 *
 * @param {Object}   props          - component props.
 * @param {string}   props.orderBy  - what the page orders the images by.
 * @param {string}   props.order    - direction of that order.
 * @param {Function} props.onChange - called to put the images in Manual order.
 * @return {Element|null} component.
 */
function OrderNotice({ orderBy, order, onChange }) {
	const isManual = 'default' === orderBy;

	if (isManual && 'desc' !== order) {
		return null;
	}

	return (
		<Notice
			className="vpf-gallery-organizer__notice"
			status="warning"
			isDismissible={false}
			actions={[
				{
					label: __('Use Manual order', 'visual-portfolio'),
					onClick: onChange,
					variant: 'link',
				},
			]}
		>
			{isManual
				? __(
						'The page shows this gallery in descending order, from the last image to the first.',
						'visual-portfolio'
					)
				: sprintf(
						// translators: %s: value of the Order By setting, such as Image Title.
						__(
							'The page shows this gallery by %s, so moving images has no effect there.',
							'visual-portfolio'
						),
						ORDER_BY_OPTIONS.find(({ value }) => value === orderBy)
							?.label || orderBy
					)}
		</Notice>
	);
}

/**
 * A window to change categories, order and content of a gallery, many images at
 * a time.
 *
 * @param {Object}   props             - component props.
 * @param {string}   props.clientId    - loop client id.
 * @param {Object}   props.previewUrls - image key to thumbnail URL.
 * @param {Function} props.onClose     - called to close the window.
 * @return {Element} component.
 */
export default function GalleryOrganizer({ clientId, previewUrls, onClose }) {
	// The editor has one undo for the whole page, and so for all its imports.
	const isImporting = useSyncExternalStore(subscribe, getIsImporting);
	const { imagesQuery, change, changeImages, ...history } = useGalleryChanges(
		clientId,
		isImporting
	);
	const { images, orderBy = 'default', order } = imagesQuery;
	const selection = useSelection(images);
	const { selected } = selection;
	const count = selected.size;

	const [isPlacing, setIsPlacing] = useState(false);
	const [isPanelOpen, setIsPanelOpen] = useState(false);
	const [reveal, setReveal] = useState(null);
	const isDragging = useRef(false);
	const mainRef = useRef();
	const categoriesMemory = useRef({});

	// There is nothing to place once the selection is cleared.
	if (isPlacing && !count) {
		setIsPlacing(false);
	}

	const setIsDragging = useCallback((value) => {
		isDragging.current = value;
	}, []);

	// A button that goes away once it did its job takes the focus with it, and
	// the keys of the window, undo among them, with the focus.
	useEffect(() => {
		const { activeElement } = document;

		if (!activeElement || activeElement === document.body) {
			(
				mainRef.current.querySelector(
					'[role="option"][tabindex="0"]'
				) || mainRef.current.closest('[role="dialog"]')
			).focus({ preventScroll: true });
		}
	});

	const move = (keys, beforeKey, hasFocus) => {
		const isMoved = changeImages((current) =>
			moveImages(current, keys, beforeKey)
		);

		setReveal({
			key: images.map(getEntryKey).find((key) => keys.has(key)),
			hasFocus,
		});
		speak(
			isMoved
				? sprintf(
						// translators: %d: number of images.
						_n(
							'%d image moved.',
							'%d images moved.',
							keys.size,
							'visual-portfolio'
						),
						keys.size
					)
				: __('The order is the same.', 'visual-portfolio')
		);
	};

	const remove = () => {
		changeImages((current) =>
			current.filter((image) => !selected.has(getEntryKey(image)))
		);
		speak(
			sprintf(
				// translators: %d: number of images.
				_n(
					'%d image removed from the gallery.',
					'%d images removed from the gallery.',
					count,
					'visual-portfolio'
				),
				count
			)
		);
	};

	const onKeyDown = (event) => {
		// Escape leaves the drag or the choice of a place, not the window.
		if ('Escape' === event.key && (isPlacing || isDragging.current)) {
			event.preventDefault();
			setIsPlacing(false);
			return;
		}

		const key = event.key.toLowerCase();

		if (!(event.metaKey || event.ctrlKey) || ('z' !== key && 'y' !== key)) {
			return;
		}

		// Or the editor behind the window would undo too.
		event.stopPropagation();

		// A text field has an undo of its own.
		if (event.target.closest('input:not([type="checkbox"])')) {
			return;
		}

		event.preventDefault();

		if ('y' === key || event.shiftKey) {
			history.redo();
		} else {
			history.undo();
		}
	};

	const buttonProps = { variant: 'secondary', __next40pxDefaultSize: true };
	let panel = (
		<p>
			{__(
				'Select images to change their categories and order.',
				'visual-portfolio'
			)}
		</p>
	);

	if (isPlacing) {
		panel = (
			<div className="vpf-gallery-organizer__placing">
				<span>
					{sprintf(
						// translators: %d: number of images.
						_n(
							'Choose a place for %d image',
							'Choose a place for %d images',
							count,
							'visual-portfolio'
						),
						count
					)}
				</span>
				<Button
					variant="tertiary"
					size="compact"
					onClick={() => setIsPlacing(false)}
				>
					{__('Cancel', 'visual-portfolio')}
				</Button>
			</div>
		);
	} else if (count) {
		panel = (
			<>
				{/* Narrow screens only, where the panel folds away under the images. */}
				<Button
					className="vpf-gallery-organizer__panel-toggle"
					icon={isPanelOpen ? chevronDown : chevronUp}
					iconPosition="right"
					aria-expanded={isPanelOpen}
					onClick={() => setIsPanelOpen(!isPanelOpen)}
				>
					{sprintf(
						// translators: %d: number of images.
						_n(
							'Edit %d image',
							'Edit %d images',
							count,
							'visual-portfolio'
						),
						count
					)}
				</Button>
				<div className="vpf-gallery-organizer__panel-body">
					<h2>{__('Categories', 'visual-portfolio')}</h2>
					<Categories
						images={images}
						selected={selected}
						memory={categoriesMemory}
						onChange={(changes) =>
							changeImages((current) =>
								changes.reduce(setCategory, current)
							)
						}
					/>
					<h2>{__('Move', 'visual-portfolio')}</h2>
					<div className="vpf-gallery-organizer__move">
						<Button
							{...buttonProps}
							onClick={() =>
								move(selected, getEntryKey(images[0]))
							}
						>
							{__('To the start', 'visual-portfolio')}
						</Button>
						<Button
							{...buttonProps}
							onClick={() => move(selected, null)}
						>
							{__('To the end', 'visual-portfolio')}
						</Button>
						<Button
							{...buttonProps}
							onClick={() => {
								setIsPlacing(true);
								speak(
									__(
										'Choose a place with the arrow keys, then press Enter.',
										'visual-portfolio'
									)
								);
							}}
						>
							{__('Choose a place…', 'visual-portfolio')}
						</Button>
					</div>
					<Button
						{...buttonProps}
						className="vpf-gallery-organizer__remove"
						isDestructive
						onClick={remove}
					>
						{__('Remove from gallery', 'visual-portfolio')}
					</Button>
				</div>
			</>
		);
	}

	return (
		<Modal
			className="vpf-gallery-organizer"
			title={__('Organize images', 'visual-portfolio')}
			isFullScreen
			headerActions={
				<>
					<Button
						size="compact"
						icon={undoIcon}
						label={
							isImporting
								? __(
										'Undo, available after the import',
										'visual-portfolio'
									)
								: __('Undo', 'visual-portfolio')
						}
						disabled={!history.canUndo}
						accessibleWhenDisabled
						onClick={history.undo}
					/>
					<Button
						size="compact"
						icon={redoIcon}
						label={
							isImporting
								? __(
										'Redo, available after the import',
										'visual-portfolio'
									)
								: __('Redo', 'visual-portfolio')
						}
						disabled={!history.canRedo}
						accessibleWhenDisabled
						onClick={history.redo}
					/>
				</>
			}
			onKeyDown={onKeyDown}
			onRequestClose={onClose}
		>
			<div className="vpf-gallery-organizer__main" ref={mainRef}>
				<div className="vpf-gallery-organizer__toolbar">
					<SelectAll selection={selection} />
					<Filter images={images} selection={selection} />
				</div>
				<div className="vpf-gallery-organizer__scroll">
					<OrderNotice
						orderBy={orderBy}
						order={order}
						onChange={() =>
							change({ orderBy: 'default', order: 'asc' })
						}
					/>
					<ImageGrid
						images={images}
						previewUrls={previewUrls}
						selection={selection}
						isPlacing={isPlacing}
						reveal={reveal}
						onMove={(keys, beforeKey) => {
							move(keys, beforeKey, true);
							setIsPlacing(false);
						}}
						onDragging={setIsDragging}
					/>
				</div>
			</div>
			<div
				className={classnames('vpf-gallery-organizer__panel', {
					'is-open': isPanelOpen,
				})}
			>
				{panel}
			</div>
		</Modal>
	);
}
