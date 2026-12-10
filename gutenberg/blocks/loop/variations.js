/**
 * WordPress dependencies
 */
import { __ } from '@wordpress/i18n';

/**
 * Internal dependencies
 */
import layouts from '../item-template/variations';
import metadata from './block.json';

// The layout each entry starts with, from `gutenberg/patterns/`.
const PATTERNS = {
	grid: 'visual-portfolio/gallery-grid-classic',
	masonry: 'visual-portfolio/gallery-masonry-classic',
	tiles: 'visual-portfolio/gallery-tiles-mosaic',
	justified: 'visual-portfolio/gallery-justified-wall',
	carousel: 'visual-portfolio/gallery-carousel-showcase',
};

const ENTRIES = [
	{
		name: 'grid',
		title: __('Grid Gallery', 'visual-portfolio'),
		description: __(
			'Images in equal cells of a fixed grid.',
			'visual-portfolio'
		),
	},
	{
		name: 'masonry',
		title: __('Masonry Gallery', 'visual-portfolio'),
		description: __(
			'Columns of equal width, each image at its own height.',
			'visual-portfolio'
		),
	},
	{
		name: 'tiles',
		title: __('Tiles Gallery', 'visual-portfolio'),
		description: __(
			'A mosaic of tiles in different sizes.',
			'visual-portfolio'
		),
	},
	{
		name: 'justified',
		title: __('Justified Gallery', 'visual-portfolio'),
		description: __(
			'Rows of an even height that fill the width, each image at its own proportions.',
			'visual-portfolio'
		),
	},
	{
		name: 'carousel',
		keywords: ['slider'],
		example: 'slider',
		title: __('Carousel Gallery', 'visual-portfolio'),
		description: __(
			'A row of slides the visitor scrolls through.',
			'visual-portfolio'
		),
	},
];

/**
 * A gallery of each layout, in the inserter.
 *
 * The loop starts as any new loop does, with its images or another source,
 * and then takes the layout of its entry rather than asking for one.
 *
 * A new gallery starts wide. The entries set it, not the default of `align`: a
 * saved gallery without the attribute keeps the width of the content.
 */
const entries = ENTRIES.map(
	({ name, title, description, keywords = [], example = name }) => ({
		name,
		title,
		description,
		scope: ['inserter'],
		keywords: [name, ...keywords, ...metadata.keywords],
		icon: {
			foreground: '#2540CC',
			src: layouts.find((layout) => name === layout.name).icon,
		},
		attributes: { align: 'wide', startLayout: PATTERNS[name] },
		isActive: ['startLayout'],
		example: {
			attributes: {
				preview_image_example: 'true',
				previewLayout: example,
			},
		},
	})
);

// The default entry stands for the loop itself in the inserter. It is active, so
// the editor counts its use and can offer the loop among the blocks used most.
export default [
	{
		name: 'gallery',
		isDefault: true,
		scope: ['inserter'],
		attributes: { align: 'wide' },
		isActive: ({ startLayout }) => !startLayout,
	},
	...entries,
];
