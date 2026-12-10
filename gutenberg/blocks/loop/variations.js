/**
 * WordPress dependencies
 */
import { __ } from '@wordpress/i18n';
import { postFeaturedImage } from '@wordpress/icons';

/**
 * Internal dependencies
 */
import { PostsIcon } from '../../loop-sources/icons';
import layouts from '../item-template/variations';
import metadata from './block.json';

const { portfolio_post_type: hasPortfolio } = window.VPGutenbergVariables;

// The layout each entry starts with, from `gutenberg/patterns/`.
const PATTERNS = {
	grid: 'visual-portfolio/gallery-grid-classic',
	masonry: 'visual-portfolio/gallery-masonry-classic',
	tiles: 'visual-portfolio/gallery-tiles-mosaic',
	justified: 'visual-portfolio/gallery-justified-wall',
	carousel: 'visual-portfolio/gallery-carousel-showcase',
	'posts-grid': 'visual-portfolio/gallery-posts-classic',
	'portfolio-grid': 'visual-portfolio/gallery-posts-classic',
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
	{
		name: 'posts-grid',
		source: 'post',
		keywords: ['blog'],
		example: 'posts',
		icon: <PostsIcon />,
		title: __('Posts Grid', 'visual-portfolio'),
		description: __(
			'Your latest blog posts in a grid, each with its image, title, categories and date.',
			'visual-portfolio'
		),
	},
	...(hasPortfolio
		? [
				{
					name: 'portfolio-grid',
					source: 'portfolio',
					keywords: ['projects'],
					example: 'posts',
					icon: postFeaturedImage,
					title: __('Portfolio Grid', 'visual-portfolio'),
					description: __(
						'Your latest portfolio projects in a grid, each with its image, title, categories and date.',
						'visual-portfolio'
					),
				},
			]
		: []),
];

/**
 * A gallery of each layout, in the inserter.
 *
 * The loop starts as any new loop does, with its images or another source,
 * and then takes the layout of its entry rather than asking for one. An entry
 * with a post type has its content too, and is inserted ready.
 *
 * A new gallery starts wide. The entries set it, not the default of `align`: a
 * saved gallery without the attribute keeps the width of the content.
 */
export default ENTRIES.map(
	({
		name,
		title,
		description,
		keywords = [],
		example = name,
		icon,
		source,
	}) => ({
		name,
		title,
		description,
		scope: ['inserter'],
		keywords: [name, ...keywords, ...metadata.keywords],
		icon: {
			foreground: '#2540CC',
			src: icon || layouts.find((layout) => name === layout.name).icon,
		},
		attributes: {
			align: 'wide',
			startLayout: PATTERNS[name],
			...(source && {
				postsQuery: {
					...metadata.attributes.postsQuery.default,
					source,
				},
			}),
		},
		isActive: ['startLayout', ...(source ? ['postsQuery.source'] : [])],
		example: {
			attributes: {
				preview_image_example: 'true',
				previewLayout: example,
			},
		},
	})
);
