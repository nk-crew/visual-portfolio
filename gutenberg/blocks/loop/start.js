/**
 * WordPress dependencies
 */
import { store as blockEditorStore } from '@wordpress/block-editor';
import {
	Button,
	DropdownMenu,
	DropZone,
	ExternalLink,
	MenuGroup,
	MenuItem,
	Placeholder,
} from '@wordpress/components';
import { useDispatch, useRegistry } from '@wordpress/data';
import { useEffect, useRef, useState } from '@wordpress/element';
import { applyFilters } from '@wordpress/hooks';
import { __, _n, sprintf } from '@wordpress/i18n';
import { chevronDown, gallery } from '@wordpress/icons';

/**
 * Internal dependencies
 */
import { getDemosUrl, getProUrl } from '../../components/pro-teaser';
import AddImages from '../../loop-sources/add-images';
import {
	ImportProgress,
	useDropImport,
	useGalleryImport,
} from '../../loop-sources/gallery-import';
import {
	getImageKey,
	prepareImage,
} from '../../loop-sources/gallery-manager/prepare-images';
import { useLoopSources } from '../../loop-sources/registry';
import SourcePicker from '../../loop-sources/source-picker';
import SkeletonItems from '../item-template/skeleton-items';
import { getTileStyles, getTilesColumns } from '../item-template/tiles';
import useEditorLayout from '../item-template/use-editor-layout';
import LayoutChooser, {
	LayoutList,
	PREVIEW_MAX_ITEMS,
	useLayouts,
} from './pattern-setup';

const { pro: isProPlugin } = window.VPGutenbergVariables;

// The layouts the step itself shows; the rest are behind "All layouts".
const LEAD_COUNT = 6;

// A line for each source the plugin ships, under its name in the menu.
const SOURCE_LINES = {
	posts: __(
		'Posts, pages, portfolio items or any other post type.',
		'visual-portfolio'
	),
	taxonomies: __(
		'Categories, tags or other terms, each with its image.',
		'visual-portfolio'
	),
	'social-stream': __(
		'A feed from Instagram, YouTube, Flickr and more.',
		'visual-portfolio'
	),
};

/**
 * The shapes of a gallery, fading out, behind the first step.
 *
 * @param {Object} props        - component props.
 * @param {Object} props.layout - the layout pattern, if chosen in the inserter.
 * @return {Element} component.
 */
function Shapes({ layout }) {
	const template = layout?.innerBlocks.find(
		({ name }) => 'visual-portfolio/item-template' === name
	)?.attributes;
	const {
		layoutType = 'masonry',
		layoutColumnCount = 3,
		layoutTiles,
	} = template || {};
	const tiles = 'tiles' === layoutType;
	const count = 'carousel' === layoutType ? 4 : 12;
	const ref = useEditorLayout({
		layoutType,
		justified: {
			rowHeightTolerance: template?.justifiedRowHeightTolerance,
			lastRow: 'justify',
		},
		itemsCount:
			'masonry' === layoutType || 'justified' === layoutType ? count : 0,
	});

	return (
		<div className="vpf-loop-start__shapes" aria-hidden="true">
			<ul
				ref={ref}
				className={`wp-block-visual-portfolio-item-template vp-layout-${layoutType}`}
				aria-busy="true"
				style={{
					'--vp-layout-columns': tiles
						? getTilesColumns(layoutTiles)
						: layoutColumnCount,
				}}
			>
				<SkeletonItems
					count={count}
					styles={tiles ? getTileStyles(layoutTiles) : undefined}
				/>
			</ul>
		</div>
	);
}

/**
 * The sources a loop may start from, as the source picker offers them.
 *
 * @param {string} value - the loop's current source.
 * @return {Array} sources.
 */
function useSources(value) {
	return applyFilters('vpf.loopSources', useLoopSources(), { value });
}

/**
 * A Pro source, offered without Pro.
 *
 * @param {Object}   props        - component props.
 * @param {Object}   props.source - the source.
 * @param {Function} props.onBack - returns to the images.
 * @return {Element} component.
 */
function ProSource({ source, onBack }) {
	return (
		<Placeholder
			icon={source.icon}
			label={source.title}
			instructions={sprintf(
				// translators: %1$s: What the source shows, %2$s: Pro plugin name.
				__('%1$s Comes with %2$s.', 'visual-portfolio'),
				SOURCE_LINES[source.name] || '',
				window.VPGutenbergVariables.pro_plugin_name
			).trim()}
		>
			<div className="vpf-loop-start__actions">
				<Button
					variant="primary"
					href={getProUrl(`loop_source_${source.name}`)}
					target="_blank"
					__next40pxDefaultSize
				>
					{__('Get Pro', 'visual-portfolio')}
				</Button>
				<Button
					variant="tertiary"
					onClick={onBack}
					__next40pxDefaultSize
				>
					{__('Back', 'visual-portfolio')}
				</Button>
			</div>
		</Placeholder>
	);
}

/**
 * The first step of an empty loop: its images, or another source.
 *
 * Images lead, because a gallery is most often a gallery of images - adding
 * them is one click, and every other source is one menu away.
 *
 * @param {Object}   props               - component props.
 * @param {Object}   props.attributes    - block attributes.
 * @param {Function} props.setAttributes - block attribute setter.
 * @param {string}   props.clientId      - block client id.
 * @param {Object}   props.layout        - the layout pattern, if chosen in the inserter.
 * @param {Function} props.onSource      - called once the source has its items.
 * @return {Element} component.
 */
export function SourceStart({
	attributes,
	setAttributes,
	clientId,
	layout,
	onSource,
}) {
	const [proSource, setProSource] = useState(null);
	const registry = useRegistry();
	const { selectBlock } = useDispatch(blockEditorStore);
	const sources = useSources(attributes.queryType);
	const hasImagesSource = sources.some(({ name }) => 'images' === name);
	const galleryImport = useGalleryImport(clientId);
	const { canUpload } = galleryImport;
	const canDropImages = canUpload && hasImagesSource && !proSource;
	const drop = useDropImport(galleryImport);
	const imageCount = attributes.imagesQuery?.images?.length || 0;
	const isShown = useRef(true);

	useEffect(() => {
		isShown.current = true;

		return () => {
			isShown.current = false;
		};
	}, []);

	useEffect(() => {
		if (imageCount && 'images' === attributes.queryType) {
			onSource();
		}
	}, [imageCount, attributes.queryType, onSource]);

	const addImages = (images) => {
		const { getBlockAttributes } = registry.select(blockEditorStore);
		const loop = getBlockAttributes(clientId);

		// The image of a URL comes once it has loaded, and the block may be gone.
		if (!loop) {
			return;
		}

		const { imagesQuery } = loop;
		const current = imagesQuery?.images || [];
		const keys = current.map(getImageKey);
		const added = images.filter(
			(image) => !keys.includes(getImageKey(image))
		);

		if (!added.length) {
			return;
		}

		registry.dispatch(blockEditorStore).updateBlockAttributes(clientId, {
			// After this step the user may have moved the loop to another source.
			...(isShown.current ? { queryType: 'images' } : {}),
			imagesQuery: { ...imagesQuery, images: [...current, ...added] },
		});

		if (isShown.current) {
			onSource();
		}
	};

	const choose = (source) => {
		if (source.isPro && !isProPlugin) {
			setProSource(source);
			return;
		}

		// The files still on their way would make the loop a gallery again.
		galleryImport.cancel();
		setAttributes({ queryType: source.name });
		onSource();
	};

	let card;

	if (proSource) {
		card = (
			<ProSource source={proSource} onBack={() => setProSource(null)} />
		);
	} else if (!hasImagesSource) {
		// A loop narrowed to other sources has no images to lead with.
		card = (
			<Placeholder
				label={__('Gallery Loop', 'visual-portfolio')}
				instructions={__(
					'Choose where the gallery takes its items from.',
					'visual-portfolio'
				)}
			>
				<SourcePicker
					value={attributes.queryType}
					onChange={(name) =>
						choose(sources.find((source) => source.name === name))
					}
				/>
			</Placeholder>
		);
	} else {
		const others = sources.filter(({ name }) => 'images' !== name);

		card = (
			<Placeholder
				icon={gallery}
				label={__('Add images', 'visual-portfolio')}
				instructions={
					canUpload
						? __(
								'Drop images, a folder or a ZIP archive here, or upload them.',
								'visual-portfolio'
							)
						: __(
								'Your account cannot upload files. Add an image by its URL.',
								'visual-portfolio'
							)
				}
			>
				<div className="vpf-loop-start__actions has-sources">
					<AddImages
						clientId={clientId}
						galleryImport={galleryImport}
						lead="upload"
						buttonProps={{
							variant: 'primary',
							__next40pxDefaultSize: true,
						}}
						menuPlacement="bottom-start"
						onSelectMedia={(media) =>
							addImages(
								media
									.filter((item) => item?.id && item.url)
									.map(prepareImage)
							)
						}
						onAddUrl={(image) => addImages([image])}
					/>
					{others.length ? (
						<DropdownMenu
							icon={chevronDown}
							label={__('Other sources', 'visual-portfolio')}
							toggleProps={{
								children: __(
									'Other sources',
									'visual-portfolio'
								),
								variant: 'tertiary',
								iconPosition: 'right',
								__next40pxDefaultSize: true,
							}}
							popoverProps={{ placement: 'bottom-start' }}
						>
							{({ onClose }) => (
								<MenuGroup
									label={__(
										'Show instead',
										'visual-portfolio'
									)}
								>
									{others.map((source) => (
										<MenuItem
											key={source.name}
											icon={source.icon}
											iconPosition="left"
											info={SOURCE_LINES[source.name]}
											suffix={
												source.isPro && !isProPlugin ? (
													<span className="vpf-loop-start__badge">
														{__(
															'Pro',
															'visual-portfolio'
														)}
													</span>
												) : null
											}
											onClick={() => {
												onClose();
												choose(source);
											}}
										>
											{source.title}
										</MenuItem>
									))}
								</MenuGroup>
							)}
						</DropdownMenu>
					) : null}
				</div>
			</Placeholder>
		);
	}

	return (
		<div
			className="vpf-loop-start"
			onDropCapture={canDropImages ? drop.onDropCapture : undefined}
		>
			{/* Gutenberg inserts an Image block if the drop reaches its outer zone. */}
			<DropZone
				className={
					canDropImages ? undefined : 'vpf-loop-start__drop-guard'
				}
				label={__('Drop images to add them', 'visual-portfolio')}
				onFilesDrop={(files) => {
					if (canDropImages) {
						selectBlock(clientId);
						drop.onFilesDrop(files);
					}
				}}
			/>
			<Shapes layout={layout} />
			{/* The editor canvas names no language, and hyphenation needs one. */}
			<div
				className="vpf-loop-start__card"
				lang={document.documentElement.lang}
			>
				{card}
				<ImportProgress galleryImport={galleryImport} />
			</div>
		</div>
	);
}

/**
 * What the previews of the layout step show of a gallery of images.
 *
 * @param {number} count - number of images.
 * @return {string} the line.
 */
function getImagesLine(count) {
	if (count > PREVIEW_MAX_ITEMS) {
		return sprintf(
			// translators: %1$d - images a preview shows, %2$d - number of images.
			_n(
				'%1$d of your %2$d image in each layout. You can change it later.',
				'%1$d of your %2$d images in each layout. You can change it later.',
				count,
				'visual-portfolio'
			),
			PREVIEW_MAX_ITEMS,
			count
		);
	}

	return sprintf(
		// translators: %d - number of images.
		_n(
			'Your %d image in each layout. You can change it later.',
			'Your %d images in each layout. You can change it later.',
			count,
			'visual-portfolio'
		),
		count
	);
}

/**
 * The second step: the gallery's layout, picked from its own content.
 *
 * @param {Object}   props             - component props.
 * @param {Object}   props.attributes  - block attributes.
 * @param {string}   props.clientId    - block client id.
 * @param {boolean}  props.isNew       - whether the content came just now.
 * @param {Function} props.buildBlocks - takes a layout, returns the blocks choosing it would insert.
 * @param {Function} props.onChoose    - called with the chosen layout.
 * @return {Element} component.
 */
export function LayoutStart({
	attributes,
	clientId,
	isNew,
	buildBlocks,
	onChoose,
}) {
	const { layouts, context } = useLayouts(clientId, attributes);
	const count = attributes.imagesQuery?.images?.length || 0;
	const galleryImport = useGalleryImport(clientId);
	const importProgress = <ImportProgress galleryImport={galleryImport} />;

	return (
		<div className="vpf-loop-layouts">
			{importProgress}
			<div className="vpf-loop-layouts__head">
				<div>
					<h2>{__('Choose a layout', 'visual-portfolio')}</h2>
					<p>
						{'images' === attributes.queryType
							? getImagesLine(count)
							: __(
									'Your items in each layout. You can change it later.',
									'visual-portfolio'
								)}
					</p>
				</div>
				<LayoutChooser
					attributes={attributes}
					clientId={clientId}
					isNew={isNew}
					isImporting={galleryImport.isActive}
					importProgress={importProgress}
					buildBlocks={buildBlocks}
					onChoose={onChoose}
					renderToggle={({ label, onClick }) => (
						<Button
							variant="tertiary"
							onClick={onClick}
							__next40pxDefaultSize
						>
							{label}
						</Button>
					)}
				/>
			</div>

			<LayoutList
				layouts={layouts.slice(0, LEAD_COUNT)}
				context={context}
				onChoose={onChoose}
			/>

			{isProPlugin ? null : (
				<p className="vpf-loop-layouts__pro">
					<span className="vpf-loop-start__badge">
						{__('Pro', 'visual-portfolio')}
					</span>{' '}
					{sprintf(
						// translators: %s: Pro plugin name.
						__(
							'Finished gallery designs with your own content come with %s.',
							'visual-portfolio'
						),
						window.VPGutenbergVariables.pro_plugin_name
					)}{' '}
					<ExternalLink href={getDemosUrl('loop_layouts_demos')}>
						{__('See the demos', 'visual-portfolio')}
					</ExternalLink>
				</p>
			)}
		</div>
	);
}
