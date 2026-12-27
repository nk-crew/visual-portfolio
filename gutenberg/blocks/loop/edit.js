import apiFetch from '@wordpress/api-fetch';
import {
	BlockAlignmentControl,
	BlockControls,
	store as blockEditorStore,
	InspectorControls,
	useBlockProps,
	useInnerBlocksProps,
} from '@wordpress/block-editor';
import { createBlock } from '@wordpress/blocks';
import {
	Notice,
	__experimentalNumberControl as NumberControl,
	PanelBody,
	RangeControl,
	ToggleControl,
	ToolbarButton,
	__experimentalVStack as VStack,
} from '@wordpress/components';
import { useDispatch, useRegistry, useSelect } from '@wordpress/data';
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import { __, _x, sprintf } from '@wordpress/i18n';
import { ProTeaserPanel } from '../../components/pro-teaser';
import { ToolsPanel, ToolsPanelItem } from '../../components/tools-panel';
import { useLoopSource } from '../../loop-sources/registry';
import SourcePicker from '../../loop-sources/source-picker';
import {
	getResetAllValues,
	useToolsPanelDropdownMenuProps,
} from '../../utils/tools-panel';
import { useIsPreview } from '../../utils/use-is-preview';
import { useRelatedTo } from '../../utils/use-related-to';
import metadata from './block.json';
import {
	applyLayoutDefaults,
	getLayoutAttributes,
	keepGallerySettings,
} from './layout-defaults';
import LightboxPanel from './lightbox-panel';
import LayoutChooser, { useLayouts } from './pattern-setup';
import {
	ClickPanel,
	getVisitorControls,
	LayoutPanel,
	PaginationControl,
	useIsLocked,
	VisitorControlsPanel,
} from './quick-settings';
import { keepControls } from './quick-settings/structure';
import { LayoutStart, SourceStart } from './start';

// The protection Pro adds to a gallery, for an install without it.
const PROTECTION_TEASERS = [
	{
		name: 'password',
		label: __('Password Protection', 'visual-portfolio'),
		line: __(
			'Ask for a password before the gallery is shown.',
			'visual-portfolio'
		),
		campaign: 'teaser_protection_password',
	},
	{
		name: 'age',
		label: __('Age Gate Protection', 'visual-portfolio'),
		line: __(
			'Ask for a date of birth before the gallery is shown.',
			'visual-portfolio'
		),
		campaign: 'teaser_protection_age',
	},
	{
		name: 'rightClick',
		label: __('Right-click Protection', 'visual-portfolio'),
		line: __(
			'Keep visitors from saving the pictures with a right click or by dragging them.',
			'visual-portfolio'
		),
		campaign: 'teaser_protection_right_click',
	},
];

const {
	plugin_url: pluginUrl,
	items_count_notice_limit: itemsCountNoticeLimit,
} = window.VPGutenbergVariables;

// Large galleries are slow to render, and the number where that starts to show
// is the one the settings screen already talks about.
const NOTICE_LIMIT = parseInt(itemsCountNoticeLimit, 10);
const NOTICE_AFTER = NOTICE_LIMIT + 5;

const PER_PAGE_ALL = -1;
const BASE_DEFAULTS = metadata.attributes.baseQuery.default;

const PAGINATION_WRAPPER = 'visual-portfolio/loop-pagination';
const PAGINATION_TRIGGER = 'visual-portfolio/loop-pagination-trigger';
const PAGINATION_CONTROLS = [
	PAGINATION_TRIGGER,
	'visual-portfolio/loop-pagination-numbers',
	'visual-portfolio/loop-pagination-next',
];

// The patterns this plugin ships, named the way their files register them.
const LAYOUT_PREFIX = 'visual-portfolio/';

/**
 * Keep `baseQuery.maxPages` in step with the query.
 *
 * It drives the editor preview of the pagination blocks. The front end
 * recalculates it per request, since saved content goes stale.
 *
 * @param {Object}   props               - block props.
 * @param {Object}   props.attributes    - block attributes.
 * @param {Function} props.setAttributes - block attribute setter.
 */
function useMaxPages({ attributes, setAttributes }) {
	const { queryType, baseQuery, postsQuery, imagesQuery, sourceQuery } =
		attributes;

	// A preview is a picture of a gallery, not a gallery: it never paginates,
	// and a request per preview is what kept the pattern chooser from ever
	// reaching an idle frame - which is when it draws them.
	const isPreview = useIsPreview();
	const relatedTo = useRelatedTo(queryType, postsQuery);
	const { __unstableMarkNextChangeAsNotPersistent } =
		useDispatch(blockEditorStore);

	// Read when a request resolves, so the pending value is never stale.
	const baseQueryRef = useRef(baseQuery);

	useEffect(() => {
		baseQueryRef.current = baseQuery;
	}, [baseQuery]);

	// Everything the endpoint needs, and the only thing that should trigger it.
	// `maxPages` is deliberately left out - it is what the request writes back.
	// Memoised on the attribute identities, so a gallery with hundreds of images
	// is not rebuilt on every render.
	const query = useMemo(
		() => ({
			queryType,
			baseQuery: { perPage: baseQuery?.perPage },
			postsQuery,
			imagesQuery,
			sourceQuery,
			relatedTo,
		}),
		[
			queryType,
			baseQuery?.perPage,
			postsQuery,
			imagesQuery,
			sourceQuery,
			relatedTo,
		]
	);

	useEffect(() => {
		if (isPreview || !query.queryType || !query.baseQuery.perPage) {
			return undefined;
		}

		// `clearTimeout` only stops a request that has not gone out yet.
		let cancelled = false;

		// Settings are usually changed in bursts - only ask once they settle.
		const timeout = setTimeout(() => {
			apiFetch({
				path: '/visual-portfolio/v1/get_max_pages/',
				method: 'POST',
				data: query,
			})
				.then((response) => {
					const maxPages = parseInt(response?.max_pages, 10);

					if (
						cancelled ||
						!maxPages ||
						maxPages === baseQueryRef.current?.maxPages
					) {
						return;
					}

					// The page counts its pages itself, so bringing the preview
					// up to date does not mark the post edited.
					__unstableMarkNextChangeAsNotPersistent();
					setAttributes({
						baseQuery: {
							...baseQueryRef.current,
							maxPages,
						},
					});
				})
				.catch((error) => {
					// eslint-disable-next-line no-console
					console.error('Error fetching max pages:', error);
				});
		}, 500);

		return () => {
			cancelled = true;
			clearTimeout(timeout);
		};
	}, [
		isPreview,
		query,
		setAttributes,
		__unstableMarkNextChangeAsNotPersistent,
	]);
}

/**
 * Whether a query finds more items than a page should carry.
 *
 * Only the images source knows its count here. Any other source is asked for
 * the pages it would have at the limit: a second page means more items.
 *
 * @param {Object}  attributes - block attributes.
 * @param {boolean} isLarge    - whether the page may carry more than the limit.
 * @return {boolean} whether the items pass the limit, false until known.
 */
function useHasManyItems(attributes, isLarge) {
	const { queryType, postsQuery, imagesQuery, sourceQuery } = attributes;
	const isImages = 'images' === queryType;
	const relatedTo = useRelatedTo(queryType, postsQuery);
	const [hasMany, setHasMany] = useState(false);

	useEffect(() => {
		setHasMany(false);

		if (!isLarge || isImages) {
			return undefined;
		}

		let cancelled = false;

		// Settings are usually changed in bursts - only ask once they settle.
		const timeout = setTimeout(() => {
			apiFetch({
				path: '/visual-portfolio/v1/get_max_pages/',
				method: 'POST',
				data: {
					queryType,
					baseQuery: { perPage: NOTICE_AFTER },
					postsQuery,
					imagesQuery,
					sourceQuery,
					relatedTo,
				},
			})
				.then((response) => {
					if (!cancelled) {
						setHasMany(1 < parseInt(response?.max_pages, 10));
					}
				})
				.catch(() => {});
		}, 500);

		return () => {
			cancelled = true;
			clearTimeout(timeout);
		};
	}, [
		isLarge,
		isImages,
		queryType,
		postsQuery,
		imagesQuery,
		sourceQuery,
		relatedTo,
	]);

	return isImages
		? isLarge && (imagesQuery?.images?.length || 0) > NOTICE_AFTER
		: hasMany;
}

/**
 * The gallery-size warning, and its "do not show this again" state.
 *
 * The state is a site option shared with the legacy inspector, so dismissing it
 * in one place dismisses it in both.
 *
 * @param {Object} props            - component props.
 * @param {Object} props.attributes - block attributes.
 * @return {Element|null} component.
 */
function ItemsCountNotice({ attributes }) {
	const [isHidden, setIsHidden] = useState(
		'hide' === window.VPGutenbergVariables.items_count_notice
	);

	const postId = useSelect(
		(select) => select('core/editor')?.getCurrentPostId() || false,
		[]
	);

	const perPage = attributes.baseQuery?.perPage;
	const isLarge =
		!isHidden && (perPage > NOTICE_AFTER || PER_PAGE_ALL === perPage);

	// A small gallery cannot render more than it holds, however high the count.
	if (!useHasManyItems(attributes, isLarge)) {
		return null;
	}

	return (
		<Notice
			status="warning"
			isDismissible={false}
			actions={[
				{
					label: __('Ok, I understand', 'visual-portfolio'),
					variant: 'link',
					onClick: () => {
						window.VPGutenbergVariables.items_count_notice = 'hide';
						setIsHidden(true);

						apiFetch({
							path: '/visual-portfolio/v1/update_gallery_items_count_notice_state',
							method: 'POST',
							data: { notice_state: 'hide', post_id: postId },
						});
					},
				},
			]}
		>
			{sprintf(
				// translators: %d: number of items a page should stay under.
				__(
					'Large galleries slow the page down. Keep the items per page under %d and add Load More or Infinite Scroll pagination.',
					'visual-portfolio'
				),
				NOTICE_LIMIT
			)}
		</Notice>
	);
}

function getLoopPagination(blocks) {
	let wrapperId;

	function hasControl(descendants) {
		return descendants.some(({ name, clientId, innerBlocks }) => {
			if ('visual-portfolio/loop' === name) {
				return false;
			}

			if (PAGINATION_WRAPPER === name) {
				wrapperId ??= clientId;
			}

			return (
				PAGINATION_CONTROLS.includes(name) || hasControl(innerBlocks)
			);
		});
	}

	return { hasPagination: hasControl(blocks), wrapperId };
}

function PaginationNotice({ clientId, perPage, queryType, imagesCount }) {
	const needsPagination =
		Number.isFinite(perPage) &&
		perPage > 0 &&
		('images' !== queryType || imagesCount > perPage);
	const hasPagination = useSelect(
		(select) =>
			needsPagination &&
			getLoopPagination(select(blockEditorStore).getBlocks(clientId))
				.hasPagination,
		[clientId, needsPagination]
	);
	const registry = useRegistry();
	const { insertBlock } = useDispatch(blockEditorStore);

	if (!needsPagination || hasPagination) {
		return null;
	}

	const addLoadMore = () => {
		const { getBlocks } = registry.select(blockEditorStore);
		const blocks = getBlocks(clientId);
		const pagination = getLoopPagination(blocks);

		if (pagination.hasPagination) {
			return;
		}

		const trigger = createBlock(PAGINATION_TRIGGER);

		if (pagination.wrapperId) {
			insertBlock(trigger, undefined, pagination.wrapperId, false);
			return;
		}

		const templateIndex = blocks.findIndex(
			({ name }) => 'visual-portfolio/item-template' === name
		);

		insertBlock(
			createBlock(PAGINATION_WRAPPER, {}, [trigger]),
			templateIndex < 0 ? blocks.length : templateIndex + 1,
			clientId,
			false
		);
	};

	return (
		<Notice
			status="info"
			isDismissible={false}
			actions={[
				{
					label: __('Add Load More', 'visual-portfolio'),
					onClick: addLoadMore,
				},
			]}
		>
			{sprintf(
				// translators: %d: number of items shown on the first page.
				__(
					'Only the first %d items show. Visitors cannot reach the rest without pagination.',
					'visual-portfolio'
				),
				perPage
			)}
		</Notice>
	);
}

/**
 * Warn about a random order that is also paged.
 *
 * A random order is drawn again on every request, so the pages of one gallery
 * would overlap and skip items. The controls carry a seed in their links to
 * hold one order still - and that seed is part of the URL, which a page cache
 * stores as a page of its own. On a cached site the pages are therefore either
 * multiplied or, where the parameter is stripped, shuffled again.
 *
 * @param {Object} props           - component props.
 * @param {Object} props.attributes - block attributes.
 * @return {Element|null} component.
 */
function RandomOrderNotice({ attributes }) {
	const { queryType, baseQuery, postsQuery, imagesQuery } = attributes;

	const isRandom =
		('images' === queryType && 'rand' === imagesQuery?.orderBy) ||
		('images' !== queryType && 'rand' === postsQuery?.orderBy);

	if (!isRandom || PER_PAGE_ALL === baseQuery?.perPage) {
		return null;
	}

	return (
		<Notice status="warning" isDismissible={false}>
			{__(
				'A random order is held still by a seed in the page links, which page caches store as separate pages. Display all items, or order the gallery some other way, if the site is cached.',
				'visual-portfolio'
			)}
		</Notice>
	);
}

/**
 * How many items a page carries, and how many pages there are.
 *
 * Its own panel, below the source, the way the core Query block keeps Display
 * below Settings: what the gallery holds is one question, how it is cut into
 * pages is another, and a reader looking for the second should not have to
 * pass the first.
 *
 * @param {Object}   props               - component props.
 * @param {Object}   props.attributes    - block attributes.
 * @param {Function} props.setAttributes - block attribute setter.
 * @param {string}   props.clientId      - block client id.
 * @return {Element} component.
 */
function DisplayPanel({
	attributes,
	setAttributes,
	clientId,
	withPagination = false,
}) {
	const { baseQuery, queryType, imagesQuery, postsQuery } = attributes;
	const perPage = baseQuery?.perPage;
	const imagesCount = imagesQuery?.images?.length || 0;
	const postsSource = postsQuery?.source || 'portfolio';

	// The page's own query is paged by the page, so the count is not ours.
	const isCurrentQuery =
		'posts' === queryType && 'current_query' === postsSource;

	// The query skips items only where it is built from a post type: other
	// sources, a manual selection and a written query have no offset.
	const hasOffset =
		'posts' === queryType &&
		!['ids', 'custom_query', 'current_query'].includes(postsSource);

	// Beside the choice of pagination, a gallery without one shows a number of
	// items rather than pages of them.
	const isUnpaged = useSelect(
		(select) =>
			withPagination &&
			!getLoopPagination(select(blockEditorStore).getBlocks(clientId))
				.hasPagination,
		[withPagination, clientId]
	);

	const setBase = (values) =>
		setAttributes({ baseQuery: { ...baseQuery, ...values } });
	const setPosts = (values) =>
		setAttributes({ postsQuery: { ...postsQuery, ...values } });

	return (
		<ToolsPanel
			label={__('Display', 'visual-portfolio')}
			dropdownMenuProps={useToolsPanelDropdownMenuProps()}
			resetAll={(filters) => {
				setBase({
					perPage: BASE_DEFAULTS.perPage,
					maxPagesLimit: BASE_DEFAULTS.maxPagesLimit,
				});

				if (hasOffset) {
					setPosts({ offset: 0 });
				}

				setAttributes(getResetAllValues(filters));
			}}
		>
			{withPagination && !isCurrentQuery ? (
				<ToolsPanelItem
					isShownByDefault
					label={__('Pagination', 'visual-portfolio')}
					hasValue={() => false}
				>
					<PaginationControl
						attributes={attributes}
						setBase={setBase}
						clientId={clientId}
					/>
				</ToolsPanelItem>
			) : null}

			<ToolsPanelItem
				isShownByDefault
				label={__('Items per page', 'visual-portfolio')}
				hasValue={() => BASE_DEFAULTS.perPage !== perPage}
				onDeselect={() => setBase({ perPage: BASE_DEFAULTS.perPage })}
			>
				{isCurrentQuery ? (
					<p className="components-base-control__help">
						{__(
							'The page this gallery is on decides how many items it shows, as it does for its own list of posts.',
							'visual-portfolio'
						)}
					</p>
				) : (
					<VStack spacing={4}>
						{/* A gallery with pages has a count per page; showing
						    all of them is for a gallery without. */}
						{withPagination &&
						!isUnpaged &&
						PER_PAGE_ALL !== perPage ? null : (
							<ToggleControl
								label={__(
									'Display all items',
									'visual-portfolio'
								)}
								help={__(
									'Render the whole gallery on a single page.',
									'visual-portfolio'
								)}
								checked={PER_PAGE_ALL === perPage}
								onChange={(checked) =>
									setBase({
										perPage: checked
											? PER_PAGE_ALL
											: BASE_DEFAULTS.perPage,
									})
								}
							/>
						)}

						{PER_PAGE_ALL === perPage ? null : (
							<RangeControl
								label={
									isUnpaged
										? __(
												'Items to show',
												'visual-portfolio'
											)
										: __(
												'Items per page',
												'visual-portfolio'
											)
								}
								help={
									isUnpaged
										? __(
												'The gallery shows this many items, and no more.',
												'visual-portfolio'
											)
										: __(
												'How many items one page of the gallery carries.',
												'visual-portfolio'
											)
								}
								min={1}
								max={100}
								value={perPage}
								onChange={(value) =>
									setBase({
										perPage: parseInt(value, 10) || 1,
									})
								}
							/>
						)}

						{withPagination ? null : (
							<PaginationNotice
								clientId={clientId}
								perPage={perPage}
								queryType={queryType}
								imagesCount={imagesCount}
							/>
						)}

						<ItemsCountNotice attributes={attributes} />

						<RandomOrderNotice attributes={attributes} />
					</VStack>
				)}
			</ToolsPanelItem>

			{hasOffset ? (
				<ToolsPanelItem
					label={_x(
						'Offset',
						'Number of posts to skip in a query',
						'visual-portfolio'
					)}
					hasValue={() => !!postsQuery?.offset}
					onDeselect={() => setPosts({ offset: 0 })}
				>
					<NumberControl
						label={_x(
							'Offset',
							'Number of posts to skip in a query',
							'visual-portfolio'
						)}
						help={__(
							'Skip this many items before the gallery begins.',
							'visual-portfolio'
						)}
						min={0}
						value={postsQuery?.offset || 0}
						onChange={(value) =>
							setPosts({ offset: parseInt(value, 10) || 0 })
						}
					/>
				</ToolsPanelItem>
			) : null}

			<ToolsPanelItem
				label={__('Max pages to show', 'visual-portfolio')}
				hasValue={() => !!baseQuery?.maxPagesLimit}
				onDeselect={() =>
					setBase({ maxPagesLimit: BASE_DEFAULTS.maxPagesLimit })
				}
			>
				<NumberControl
					label={__('Max pages to show', 'visual-portfolio')}
					help={__(
						'Limit the pages you want to show, even if the query has more results. To show all pages use 0 (zero).',
						'visual-portfolio'
					)}
					min={0}
					value={baseQuery?.maxPagesLimit || 0}
					onChange={(value) =>
						setBase({ maxPagesLimit: parseInt(value, 10) || 0 })
					}
				/>
			</ToolsPanelItem>
		</ToolsPanel>
	);
}

/**
 * What narrows the query of the selected source, when it has anything to narrow.
 *
 * Below Display, the way the core Query block orders its own: the shape of the
 * query, then how it is paged, then what is left out of it.
 *
 * @param {Object} props - component props, forwarded to the source panel.
 * @return {Element|null} component.
 */
function SourceFiltersPanel(props) {
	const source = useLoopSource(props.attributes.queryType);

	if (!source?.FiltersPanel) {
		return null;
	}

	const { FiltersPanel } = source;

	return <FiltersPanel {...props} />;
}

/**
 * The settings panel of the selected source.
 *
 * A source with no panel is one this install cannot edit yet - a Pro source
 * before Phase 7. A source nothing registers, such as one of a plugin that is no
 * longer active, is told about by the status panel. The attributes of either are
 * never touched, so the loop keeps them.
 *
 * @param {Object} props - component props, forwarded to the source panel.
 * @return {Element|null} component.
 */
function SourcePanel(props) {
	const source = useLoopSource(props.attributes.queryType);

	if (source?.SettingsPanel) {
		const { SettingsPanel } = source;

		return <SettingsPanel {...props} />;
	}

	if (!source) {
		return null;
	}

	return (
		<PanelBody title={source.title}>
			<p>
				{__(
					'This source is set up and working. Editing it here arrives in the next update.',
					'visual-portfolio'
				)}
			</p>
		</PanelBody>
	);
}

/**
 * Block metadata that core does not read as a locked pattern.
 *
 * Core puts every block with a `patternName` behind "Edit pattern", and has no
 * way to opt one block out. A layout is a starting point, so the name is dropped
 * and what else the metadata holds, the name in the List View first of all,
 * stays.
 *
 * @param {Object} metadata - block metadata.
 * @return {Object} the metadata without the pattern name.
 */
function withoutPatternName({ patternName, ...metadata } = {}) {
	return metadata;
}

/**
 * Lock a layout core inserted the way a new gallery is locked.
 *
 * The inserter names the pattern on the block it inserts, as core does for any
 * pattern, and core treats the name as the section's. The lock takes its place,
 * so the gallery shows its own settings rather than a pattern's. The name of
 * someone else's pattern stays, along with its lock.
 *
 * @param {Object}   props               - block props.
 * @param {Object}   props.attributes    - block attributes.
 * @param {Function} props.setAttributes - block attribute setter.
 */
function useUnlockedLayout({ attributes: { metadata }, setAttributes }) {
	const isPreview = useIsPreview();
	const { __unstableMarkNextChangeAsNotPersistent } =
		useDispatch(blockEditorStore);
	const isOwnLayout = metadata?.patternName?.startsWith(LAYOUT_PREFIX);

	useEffect(() => {
		if (isPreview || !isOwnLayout) {
			return;
		}

		__unstableMarkNextChangeAsNotPersistent();
		setAttributes({
			metadata: withoutPatternName(metadata),
			templateLock: 'contentOnly',
		});
	}, [
		isPreview,
		isOwnLayout,
		metadata,
		setAttributes,
		__unstableMarkNextChangeAsNotPersistent,
	]);
}

/**
 * The blocks and attributes a layout makes, for the loop's source.
 *
 * @param {Object} layout     - chosen layout, from `useLayouts`.
 * @param {Object} attributes - loop attributes.
 * @return {Object} `{ blocks, attributes }`.
 */
function buildLayout(layout, attributes) {
	return {
		blocks: applyLayoutDefaults(layout.innerBlocks, attributes.queryType),
		attributes: {
			...getLayoutAttributes(attributes),
			metadata: withoutPatternName(layout.blocks[0].attributes.metadata),
		},
	};
}

/**
 * What an empty loop shows: its content, then its layout.
 *
 * The order is the point. A layout is previewed by rendering it, so a gallery
 * of images has to have its images before the previews can be of anything - and
 * a preview of somebody else's photographs is not a choice between layouts.
 *
 * @param {Object}   props               - component props.
 * @param {Object}   props.attributes    - block attributes.
 * @param {Function} props.setAttributes - block attribute setter.
 * @param {string}   props.clientId      - block client id.
 * @return {Element} component.
 */
function LoopPlaceholder({ attributes, setAttributes, clientId }) {
	const [step, setStep] = useState('source');
	const registry = useRegistry();
	const { replaceInnerBlocks, __unstableMarkNextChangeAsNotPersistent } =
		useDispatch(blockEditorStore);
	const { layouts } = useLayouts(clientId, attributes);
	const { getBlockAttributes } = useSelect(blockEditorStore);
	// A project page pattern brings its galleries with their layouts.
	const ownBlocks = useSelect(
		(select) => select(blockEditorStore).getBlocks(clientId),
		[clientId]
	);
	const hasLayout = 0 < ownBlocks.length;

	// Images a gallery comes with are of a draft, a copy or an undo.
	const [isNew] = useState(!attributes.imagesQuery?.images?.length);

	// An inserter entry names its layout; the chooser is for the others. Read
	// once and for new content only, so an undo that brings the attribute back
	// does not apply it again.
	const [entryLayout] = useState(isNew ? attributes.startLayout : undefined);
	const startLayout = layouts.find(({ name }) => entryLayout === name);

	const choose = (layout, loopAttributes) => {
		const made = buildLayout(layout, attributes);

		registry.batch(() => {
			setAttributes({
				...made.attributes,
				...loopAttributes,
				templateLock: 'contentOnly',
				startLayout: undefined,
			});
			replaceInnerBlocks(clientId, made.blocks);
		});
	};

	const chooseRef = useRef(choose);

	chooseRef.current = choose;

	useEffect(() => {
		if ('layout' === step && startLayout) {
			chooseRef.current(startLayout);
		}
	}, [startLayout, step]);

	const chooseSource = useCallback(() => {
		if (hasLayout) {
			const { queryType, baseQuery } = getBlockAttributes(clientId);

			// One step of the history with the images or the source: an undo
			// of this change alone would find them there and repeat it.
			__unstableMarkNextChangeAsNotPersistent();
			setAttributes({
				templateLock: 'contentOnly',
				startLayout: undefined,
				// The count of a pattern is for its preview. A gallery of
				// images shows them all.
				...('images' === queryType
					? { baseQuery: { ...baseQuery, perPage: PER_PAGE_ALL } }
					: {}),
			});
		} else {
			setStep('layout');
		}
	}, [
		hasLayout,
		clientId,
		setAttributes,
		getBlockAttributes,
		__unstableMarkNextChangeAsNotPersistent,
	]);

	if ('source' === step) {
		return (
			<SourceStart
				attributes={attributes}
				setAttributes={setAttributes}
				clientId={clientId}
				layout={hasLayout ? { innerBlocks: ownBlocks } : startLayout}
				onSource={chooseSource}
			/>
		);
	}

	if (startLayout) {
		return null;
	}

	return (
		<LayoutStart
			attributes={attributes}
			clientId={clientId}
			isNew={isNew}
			buildBlocks={(layout) => buildLayout(layout, attributes).blocks}
			onChoose={choose}
		/>
	);
}

/**
 * Another layout for a gallery, as core's "Change design" does for a Query
 * block. The items stay; the blocks that show them are replaced.
 *
 * @param {Object}   props               - component props.
 * @param {Object}   props.attributes    - block attributes.
 * @param {Function} props.setAttributes - block attribute setter.
 * @param {string}   props.clientId      - block client id.
 * @return {Element} component.
 */
function ChangeLayout({ attributes, setAttributes, clientId }) {
	const registry = useRegistry();
	const { replaceInnerBlocks } = useDispatch(blockEditorStore);

	const buildBlocks = (layout) => {
		const current = registry.select(blockEditorStore).getBlocks(clientId);

		return keepControls(
			keepGallerySettings(
				layout.innerBlocks,
				current,
				attributes.queryType
			),
			current,
			getVisitorControls(attributes.queryType)
		);
	};

	const choose = (layout, loopAttributes) => {
		const { getBlockRootClientId, getPatternsByBlockTypes } =
			registry.select(blockEditorStore);
		const name = attributes.metadata?.name;
		// A name a layout gave goes with it; a name the user gave stays.
		const isLayoutName =
			!name ||
			getPatternsByBlockTypes(
				'visual-portfolio/loop',
				getBlockRootClientId(clientId)
			).some(({ title }) => name === title);

		registry.batch(() => {
			setAttributes({
				metadata: withoutPatternName({
					...attributes.metadata,
					name: isLayoutName
						? layout.blocks[0].attributes.metadata?.name
						: name,
				}),
				...loopAttributes,
			});
			replaceInnerBlocks(clientId, buildBlocks(layout));
		});
	};

	return (
		<LayoutChooser
			attributes={attributes}
			clientId={clientId}
			help={__(
				'Items per page, pagination, filters and sort, and what a click opens stay as they are.',
				'visual-portfolio'
			)}
			buildBlocks={buildBlocks}
			onChoose={choose}
			renderToggle={({ onClick }) => (
				<BlockControls group="other">
					<ToolbarButton onClick={onClick}>
						{__('Change layout', 'visual-portfolio')}
					</ToolbarButton>
				</BlockControls>
			)}
		/>
	);
}

/**
 * Block Edit Component
 * @param props
 */
export default function BlockEdit(props) {
	const { attributes, setAttributes, clientId } = props;
	const { previewLayout, preview_image_example: previewExample } = attributes;

	useMaxPages({ attributes, setAttributes });
	useUnlockedLayout({ attributes, setAttributes });

	const hasInnerBlocks = useSelect(
		(select) => !!select(blockEditorStore).getBlocks(clientId).length,
		[clientId]
	);

	const blockProps = useBlockProps({ className: 'vp-block-loop' });
	const innerBlocksProps = useInnerBlocksProps(
		{},
		{ templateLock: attributes.templateLock }
	);
	const isLocked = useIsLocked(clientId);
	const isPreview = useIsPreview();

	// Display block preview if needed.
	if ('true' === previewExample) {
		return (
			<div className="vpf-example-preview">
				<img
					src={`${pluginUrl}/assets/admin/images/example-${previewLayout}.png`}
					alt={`Preview of ${previewLayout} layout`}
				/>
			</div>
		);
	}

	// `startLayout` stays until the first step is done, so a gallery that lost
	// its images later does not start over.
	const isWaiting = !isPreview && !!attributes.startLayout;

	if (!hasInnerBlocks || isWaiting) {
		return (
			<div {...blockProps}>
				<LoopPlaceholder
					attributes={attributes}
					setAttributes={setAttributes}
					clientId={clientId}
				/>
			</div>
		);
	}

	return (
		<div {...blockProps}>
			{/* A synced loop takes its items from the Saved Layout. */}
			{!attributes.savedLayout?.id && (
				<ChangeLayout
					attributes={attributes}
					setAttributes={setAttributes}
					clientId={clientId}
				/>
			)}
			{/* Core shows a section only the `other` group of its toolbar,
			    leaving out even the width; the gallery keeps that one. */}
			{isLocked ? (
				<BlockControls group="other">
					<BlockAlignmentControl
						value={attributes.align}
						onChange={(align) => setAttributes({ align })}
						controls={['none', 'wide', 'full']}
					/>
				</BlockControls>
			) : null}
			{/* A locked gallery shows the settings people change most, in
			    the order they set a gallery up: what it shows, how it is laid
			    out, what visitors can do with it, then what a click opens.
			    The rest waits behind Edit pattern. */}
			{isLocked ? (
				<InspectorControls group="content">
					<SourcePanel
						attributes={attributes}
						setAttributes={setAttributes}
						clientId={clientId}
					/>
					<SourceFiltersPanel
						attributes={attributes}
						setAttributes={setAttributes}
						clientId={clientId}
					/>
					{!attributes.savedLayout?.id && (
						<LayoutPanel clientId={clientId} />
					)}
					<VisitorControlsPanel
						attributes={attributes}
						clientId={clientId}
					/>
					<DisplayPanel
						attributes={attributes}
						setAttributes={setAttributes}
						clientId={clientId}
						withPagination
					/>
					{!attributes.savedLayout?.id && (
						<ClickPanel
							clientId={clientId}
							queryType={attributes.queryType}
						/>
					)}
					<LightboxPanel
						attributes={attributes}
						setAttributes={setAttributes}
						clientId={clientId}
					/>
				</InspectorControls>
			) : null}
			{/* The order is the one the core Query block uses, and it is an
			    argument rather than a habit: what the gallery is made of,
			    then how it is cut into pages, then what narrows it. */}
			<InspectorControls>
				<PanelBody title={__('Content Source', 'visual-portfolio')}>
					<SourcePicker
						value={attributes.queryType}
						onChange={(name) => setAttributes({ queryType: name })}
					/>
				</PanelBody>

				<SourcePanel
					attributes={attributes}
					setAttributes={setAttributes}
					clientId={clientId}
				/>

				<DisplayPanel
					attributes={attributes}
					setAttributes={setAttributes}
					clientId={clientId}
				/>

				<SourceFiltersPanel
					attributes={attributes}
					setAttributes={setAttributes}
					clientId={clientId}
				/>

				<LightboxPanel
					attributes={attributes}
					setAttributes={setAttributes}
					clientId={clientId}
				/>
			</InspectorControls>
			{/* Who may see the gallery is a choice about the whole of it, so a
			    locked one keeps it beside the quick settings. */}
			<ProTeaserPanel
				label={__('Protection', 'visual-portfolio')}
				items={PROTECTION_TEASERS}
				group={isLocked ? 'content' : undefined}
			/>
			<div {...innerBlocksProps} />
		</div>
	);
}
