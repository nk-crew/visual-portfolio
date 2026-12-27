import {
	DndContext,
	DragOverlay,
	MouseSensor,
	TouchSensor,
	useDraggable,
	useSensor,
	useSensors,
} from '@dnd-kit/core';
import { speak } from '@wordpress/a11y';
import { Icon } from '@wordpress/components';
import {
	createPortal,
	memo,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import { __, isRTL, sprintf } from '@wordpress/i18n';
import { check } from '@wordpress/icons';
import classnames from 'classnames/dedupe';

import { getImageKey } from '../prepare-images';
import PreviewMedia from '../preview-media';
import { getEntryKey } from './changes';

const TILE = '.vpf-gallery-organizer__tile';

// How close to the edge of the list the pointer scrolls it, in pixels.
const SCROLL_EDGE = 56;

// A second tap or press of Enter this soon was meant for the button that was
// there, in ms.
const DOUBLE_TAP = 400;

// `@dnd-kit` speaks of its own drags in English, and the window says where the
// images went by itself.
const SILENT = {
	onDragStart: () => undefined,
	onDragOver: () => undefined,
	onDragEnd: () => undefined,
	onDragCancel: () => undefined,
};

function getScroller(grid) {
	return grid.closest('.vpf-gallery-organizer__scroll');
}

function getTile(grid, index) {
	return grid.querySelector(`[data-index="${index}"]`);
}

function getColumns(grid) {
	return window.getComputedStyle(grid).gridTemplateColumns.split(' ').length;
}

function getGap(grid) {
	return parseFloat(window.getComputedStyle(grid).columnGap) || 0;
}

/**
 * The tile nearest to a point, and the half of it the point is in.
 *
 * The tiles are all one size, so a few hundred of them need no measuring.
 *
 * @param {Element} grid - the grid.
 * @param {number}  x    - viewport coordinate.
 * @param {number}  y    - viewport coordinate.
 * @return {{index: number, side: string}} place.
 */
function getPlaceAt(grid, x, y) {
	const total = grid.querySelectorAll(TILE).length;
	const first = getTile(grid, 0).getBoundingClientRect();
	const gap = getGap(grid);
	const columns = getColumns(grid);
	const fromStart = isRTL() ? first.right - x : x - first.left;
	const column = Math.min(
		columns - 1,
		Math.max(0, Math.floor((fromStart + gap / 2) / (first.width + gap)))
	);
	const row = Math.max(
		0,
		Math.floor((y - first.top + gap / 2) / (first.height + gap))
	);
	const index = row * columns + column;

	if (index >= total) {
		return { index: total - 1, side: 'after' };
	}

	const inTile = fromStart - column * (first.width + gap);

	return { index, side: inTile < first.width / 2 ? 'before' : 'after' };
}

// Under the pointer the dragged images would hide the line that shows the place.
function moveBesidePointer({ activatorEvent, activeNodeRect, transform }) {
	if (!activatorEvent || !activeNodeRect) {
		return transform;
	}

	const point = activatorEvent.touches?.[0] || activatorEvent;

	return {
		...transform,
		x: transform.x + point.clientX - activeNodeRect.left + 16,
		y: transform.y + point.clientY - activeNodeRect.top + 16,
	};
}

export function getImageLabel(image, position) {
	return (
		image.title ||
		sprintf(
			// translators: %d: position of the image in the gallery.
			__('Image %d', 'visual-portfolio'),
			position
		)
	);
}

/**
 * Memoised: selecting one image re-renders one tile, not the whole gallery.
 */
const Tile = memo(function Tile({
	image,
	url,
	index,
	position,
	total,
	isSelected,
	isCurrent,
	isPlacing,
	onClick,
	onCheckPointerDown,
}) {
	const { setNodeRef, listeners } = useDraggable({
		id: getEntryKey(image),
		disabled: isPlacing,
	});

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: the listbox handles the keys of its options.
		<div
			ref={setNodeRef}
			className="vpf-gallery-organizer__tile"
			role="option"
			aria-selected={isSelected}
			aria-posinset={index + 1}
			aria-setsize={total}
			aria-label={[
				getImageLabel(image, position),
				...(image.categories || []),
			].join(', ')}
			tabIndex={isCurrent ? 0 : -1}
			data-index={index}
			onClick={(event) => onClick(event, index)}
			{...listeners}
		>
			{url ? (
				<PreviewMedia url={url} loading="lazy" />
			) : (
				<span className="vpf-gallery-manager__preview-empty" />
			)}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer shortcut, the option itself is the control. */}
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: as above. */}
			<span
				className="vpf-gallery-organizer__check"
				onPointerDown={(event) => onCheckPointerDown(event, index)}
				onMouseDown={(event) => event.stopPropagation()}
				onTouchStart={(event) => event.stopPropagation()}
				onClick={(event) => event.stopPropagation()}
			>
				<span>
					{isSelected ? <Icon icon={check} size={20} /> : null}
				</span>
			</span>
		</div>
	);
});

/**
 * Images to select and to move as a group.
 *
 * One Tab stop. The arrows walk the images, Space selects, Shift extends. While
 * a place is being chosen, the same keys and a click choose it.
 *
 * @param {Object}   props             - component props.
 * @param {Array}    props.images      - gallery images.
 * @param {Object}   props.previewUrls - image key to thumbnail URL.
 * @param {Object}   props.selection   - from `useSelection()`.
 * @param {boolean}  props.isPlacing   - whether a place for the selected images is being chosen.
 * @param {Object}   props.reveal      - `{ key, hasFocus }` of the image to scroll to.
 * @param {Function} props.onMove      - called with the keys to move and the key they go before.
 * @param {Function} props.onDragging  - called with whether images are being dragged.
 * @return {Element} component.
 */
export default function ImageGrid({
	images,
	previewUrls,
	selection,
	isPlacing,
	reveal,
	onMove,
	onDragging,
}) {
	const { visible, selected, select, selectAll, hold, anchor } = selection;
	const gridRef = useRef();
	const [currentKey, setCurrentKey] = useState(null);
	const [place, setPlace] = useState(null);
	const [draggedKey, setDraggedKey] = useState(null);
	const [line, setLine] = useState(null);
	const placingSince = useRef(0);
	const pointer = useRef(null);

	const visibleRef = useRef(visible);
	visibleRef.current = visible;

	const positions = useMemo(
		() =>
			new Map(
				images.map((image, index) => [getEntryKey(image), index + 1])
			),
		[images]
	);

	const currentIndex = Math.max(
		0,
		visible.findIndex((image) => getEntryKey(image) === currentKey)
	);

	const sensors = useSensors(
		useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
		// Held first, or the images could not be scrolled with a finger.
		useSensor(TouchSensor, {
			activationConstraint: { delay: 300, tolerance: 8 },
		})
	);

	const focusTile = useCallback((index) => {
		const tile = getTile(gridRef.current, index);

		tile?.focus({ preventScroll: true });
		tile?.scrollIntoView({ block: 'nearest' });
	}, []);

	// The image a place is before, null for the end of the gallery.
	const getBeforeKey = ({ index, side }) => {
		const key = getEntryKey(visible[index]);

		if ('before' === side) {
			return key;
		}

		// The next one in the gallery, which a filter can leave out.
		const next = images[positions.get(key)];

		return next ? getEntryKey(next) : null;
	};

	// Choosing starts from the first image on screen. Before the paint, or a key
	// pressed right away would find no place to move.
	useLayoutEffect(() => {
		if (!isPlacing) {
			setPlace(null);
			return;
		}

		const grid = gridRef.current;
		const { top } = getScroller(grid).getBoundingClientRect();
		const index = Math.max(
			0,
			[...grid.querySelectorAll(TILE)].findIndex(
				(tile) => tile.getBoundingClientRect().top >= top
			)
		);

		setPlace({ index, side: 'before' });
		focusTile(index);
		placingSince.current = window.performance.now();
	}, [isPlacing, focusTile]);

	// The list can get shorter meanwhile, by a filter or an undo.
	if (place && place.index >= visible.length) {
		setPlace({ index: visible.length - 1, side: 'after' });
	}

	useLayoutEffect(() => {
		const tile = place && getTile(gridRef.current, place.index);

		if (!tile) {
			setLine(null);
			return;
		}

		const gap = getGap(gridRef.current);
		const isOnRight = ('after' === place.side) !== isRTL();

		setLine({
			top: tile.offsetTop,
			height: tile.offsetHeight,
			left:
				tile.offsetLeft +
				(isOnRight ? tile.offsetWidth + gap / 2 : -gap / 2),
		});
	}, [place, visible]);

	useEffect(() => {
		if (!reveal) {
			return;
		}

		const tile = getTile(
			gridRef.current,
			visibleRef.current.findIndex(
				(image) => getEntryKey(image) === reveal.key
			)
		);

		tile?.scrollIntoView({ block: 'center' });
		setCurrentKey(reveal.key);

		if (reveal.hasFocus) {
			tile?.focus({ preventScroll: true });
		}
	}, [reveal]);

	// Counted from what was selected before the range, so a shorter range takes
	// back what a longer one added.
	const selectTo = (index, isOn = anchor.current?.isOn) => {
		const from = visible.findIndex(
			(image) => getEntryKey(image) === anchor.current?.key
		);

		if (-1 === from) {
			return false;
		}

		const next = new Set(anchor.current.base);

		visible
			.slice(Math.min(from, index), Math.max(from, index) + 1)
			.map(getEntryKey)
			.forEach((key) => {
				if (isOn) {
					next.add(key);
				} else {
					next.delete(key);
				}
			});
		select(next);

		return true;
	};

	const toggle = (index) => {
		const key = getEntryKey(visible[index]);

		anchor.current = { key, isOn: !selected.has(key), base: selected };
		selectTo(index);
	};

	// With Shift, an image that was not selected gets selected, also after a
	// click that took another one out.
	const pick = (index, isRange) => {
		const { isOn, base } = anchor.current || {};
		const key = getEntryKey(visible[index]);

		if (!isRange || !selectTo(index, isOn || !base?.has(key))) {
			toggle(index);
		}
	};

	// Dragging over the check marks selects from the first image to the one
	// under the pointer, in the order of the gallery.
	const startSweep = (event, index) => {
		if (event.button || isPlacing) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();
		getTile(gridRef.current, index).focus({ preventScroll: true });
		pick(index, event.shiftKey);

		if (event.shiftKey) {
			return;
		}

		// Under a filter, an image leaves the screen with the selection, and
		// the pointer would go on over other images.
		hold(true);

		const scroller = getScroller(gridRef.current);
		const point = { x: event.clientX, y: event.clientY };
		let frame;

		const sweep = () =>
			selectTo(getPlaceAt(gridRef.current, point.x, point.y).index);
		const scroll = () => {
			const { top, bottom } = scroller.getBoundingClientRect();
			const beyond =
				Math.max(0, point.y - bottom + SCROLL_EDGE) +
				Math.min(0, point.y - top - SCROLL_EDGE);

			if (beyond) {
				scroller.scrollTop += beyond / 4;
				sweep();
			}

			frame = window.requestAnimationFrame(scroll);
		};
		const move = (moveEvent) => {
			point.x = moveEvent.clientX;
			point.y = moveEvent.clientY;
			sweep();

			// Only a pointer that moved scrolls: the first image can be at the
			// edge already.
			frame = frame || window.requestAnimationFrame(scroll);
		};
		const end = () => {
			hold(false);
			window.cancelAnimationFrame(frame);
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', end);
			window.removeEventListener('pointercancel', end);
		};

		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', end);
		window.addEventListener('pointercancel', end);
	};

	const isDoubleTap = () =>
		window.performance.now() - placingSince.current < DOUBLE_TAP;

	const click = (event, index) => {
		if (!isPlacing) {
			pick(index, event.shiftKey);
		} else if (!isDoubleTap()) {
			onMove(
				selected,
				getBeforeKey(
					getPlaceAt(gridRef.current, event.clientX, event.clientY)
				)
			);
		}
	};

	// The tiles are memoised, so what they call stays the same function.
	const handlers = useRef({});
	handlers.current = { click, startSweep };

	const onTileClick = useCallback(
		(event, index) => handlers.current.click(event, index),
		[]
	);
	const onCheckPointerDown = useCallback(
		(event, index) => handlers.current.startSweep(event, index),
		[]
	);

	const movePlace = (step) => {
		// Whoever walks to a place means the next key.
		placingSince.current = 0;

		const total = visible.length;
		const from = place.index + ('after' === place.side ? 1 : 0);
		const next = Math.min(total, Math.max(0, from + step));

		if (next === total) {
			setPlace({ index: total - 1, side: 'after' });
			focusTile(total - 1);

			const last = visible[total - 1];
			const lastPosition = positions.get(getEntryKey(last));

			// A filter can hide the images after it.
			speak(
				lastPosition === images.length
					? __('At the end', 'visual-portfolio')
					: sprintf(
							// translators: %1$s: image title, %2$d: position of the image in the gallery.
							__('After %1$s, position %2$d', 'visual-portfolio'),
							getImageLabel(last, lastPosition),
							lastPosition
						)
			);
			return;
		}

		const position = positions.get(getEntryKey(visible[next]));

		setPlace({ index: next, side: 'before' });
		focusTile(next);
		speak(
			sprintf(
				// translators: %1$s: image title, %2$d: position of the image in the gallery.
				__('Before %1$s, position %2$d', 'visual-portfolio'),
				getImageLabel(visible[next], position),
				position
			)
		);
	};

	const onKeyDown = (event) => {
		const { key, shiftKey } = event;
		const columns = getColumns(gridRef.current);
		const next = isRTL() ? -1 : 1;
		const step = {
			ArrowRight: next,
			ArrowLeft: -next,
			ArrowDown: columns,
			ArrowUp: -columns,
			PageDown: columns * 4,
			PageUp: columns * -4,
			Home: -Infinity,
			End: Infinity,
		}[key];
		const isModified = event.metaKey || event.ctrlKey;

		if (isPlacing && step) {
			movePlace(step);
		} else if (isPlacing && ('Enter' === key || ' ' === key)) {
			if (!event.repeat && !isDoubleTap()) {
				onMove(selected, getBeforeKey(place));
			}
		} else if (isPlacing) {
			return;
		} else if (step) {
			const index = Math.min(
				visible.length - 1,
				Math.max(0, currentIndex + step)
			);

			if (shiftKey) {
				anchor.current = anchor.current || {
					key: getEntryKey(visible[currentIndex]),
					isOn: true,
					base: selected,
				};
				selectTo(index);
			}

			focusTile(index);
		} else if (' ' === key) {
			pick(currentIndex, shiftKey);
		} else if (isModified && 'a' === key.toLowerCase()) {
			selectAll(true);
			speak(
				sprintf(
					// translators: %d: number of selected images.
					__('%d selected', 'visual-portfolio'),
					visible.length
				)
			);
		} else {
			return;
		}

		event.preventDefault();
		event.stopPropagation();
	};

	// The move that starts a drag with a mouse can be its last one.
	useEffect(() => {
		const remember = (event) => {
			pointer.current = event;
		};

		window.addEventListener('mousemove', remember, true);

		return () => window.removeEventListener('mousemove', remember, true);
	}, []);

	// `@dnd-kit` reports how far the pointer went, not which image it is over
	// once the list scrolled under it.
	useEffect(() => {
		if (null === draggedKey) {
			return undefined;
		}

		const follow = () => {
			if (pointer.current) {
				const { clientX, clientY } = pointer.current;

				setPlace(getPlaceAt(gridRef.current, clientX, clientY));
			}
		};
		const move = (event) => {
			pointer.current = event.touches?.[0] || event;
			follow();
		};

		follow();
		window.addEventListener('mousemove', move);
		window.addEventListener('touchmove', move);
		document.addEventListener('scroll', follow, true);

		return () => {
			window.removeEventListener('mousemove', move);
			window.removeEventListener('touchmove', move);
			document.removeEventListener('scroll', follow, true);
		};
	}, [draggedKey]);

	// Dragging a selected image takes the whole selection along.
	const draggedKeys = selected.has(draggedKey)
		? selected
		: new Set([draggedKey]);
	const draggedImages = visible.filter((image) =>
		draggedKeys.has(getEntryKey(image))
	);

	const endDrag = () => {
		setDraggedKey(null);
		setPlace(null);
		onDragging(false);
	};

	return (
		<DndContext
			sensors={sensors}
			accessibility={{ container: document.body, announcements: SILENT }}
			onDragStart={({ active, activatorEvent }) => {
				// A finger starts a drag by holding still, over no place yet.
				if (activatorEvent.touches) {
					pointer.current = null;
				}
				setDraggedKey(active.id);
				onDragging(true);
			}}
			onDragCancel={endDrag}
			onDragEnd={() => {
				if (place) {
					onMove(draggedKeys, getBeforeKey(place));
				}
				endDrag();
			}}
		>
			<div
				ref={gridRef}
				role="listbox"
				aria-multiselectable="true"
				aria-label={__('Gallery images', 'visual-portfolio')}
				className={classnames('vpf-gallery-organizer__grid', {
					'is-placing': isPlacing,
					'is-dragging': null !== draggedKey,
				})}
				onFocus={({ target }) =>
					setCurrentKey(getEntryKey(visible[target.dataset.index]))
				}
				onKeyDown={onKeyDown}
				onMouseMove={
					isPlacing
						? ({ clientX, clientY }) =>
								setPlace(
									getPlaceAt(
										gridRef.current,
										clientX,
										clientY
									)
								)
						: undefined
				}
			>
				{visible.map((image, index) => {
					const key = getEntryKey(image);

					return (
						<Tile
							key={key}
							image={image}
							url={previewUrls[getImageKey(image)]}
							index={index}
							position={positions.get(key)}
							total={visible.length}
							isSelected={selected.has(key)}
							isCurrent={index === currentIndex}
							isPlacing={isPlacing}
							onClick={onTileClick}
							onCheckPointerDown={onCheckPointerDown}
						/>
					);
				})}
				{line ? (
					<span
						className="vpf-gallery-organizer__line"
						style={line}
					/>
				) : null}
			</div>
			{visible.length ? null : (
				<p className="vpf-gallery-organizer__empty">
					{__('No images here.', 'visual-portfolio')}
				</p>
			)}

			{/* In the body, as the window clips what leaves it. */}
			{createPortal(
				<DragOverlay
					dropAnimation={null}
					// Over the window, which is on the layer of core's modals.
					zIndex={1000001}
					modifiers={[moveBesidePointer]}
				>
					{null !== draggedKey ? (
						<div className="vpf-gallery-organizer-drag">
							{draggedImages.slice(0, 3).map((image) => (
								<PreviewMedia
									key={getEntryKey(image)}
									url={previewUrls[getImageKey(image)]}
								/>
							))}
							{draggedImages.length > 1 ? (
								<span>{draggedImages.length}</span>
							) : null}
						</div>
					) : null}
				</DragOverlay>,
				document.body
			)}
		</DndContext>
	);
}
