import './block';
import './block-saved';
// Sources have to exist before the loop's inspector asks for them.
import './loop-sources';
import './blocks/loop';
import './blocks/loop-filter';
import './blocks/loop-filter-item';
import './blocks/loop-pagination';
import './blocks/loop-pagination-trigger';
import './blocks/loop-pagination-next';
import './blocks/loop-pagination-numbers';
import './blocks/loop-pagination-previous';
import './blocks/loop-pagination-end';
import './blocks/loop-carousel-nav';
import './blocks/loop-carousel-previous';
import './blocks/loop-carousel-next';
import './blocks/loop-carousel-indicator';
import './blocks/loop-carousel-autoplay';
import './blocks/loop-carousel-thumbnails';
import './blocks/loop-sort';
import './blocks/loop-search';
import './blocks/loop-no-results';
import './blocks/loop-query-total';
import './blocks/item-template';
import './blocks/item-image';
import './blocks/item-cover';
import './blocks/item-title';
import './blocks/item-description';
import './blocks/item-categories';
import './blocks/item-author';
import './blocks/item-date';
import './blocks/item-index';
import './blocks/item-meta';
import './blocks/item-read-more';
import './extensions/block-id';
import './extensions/classic-icon-with-overlay';
import './extensions/items-count-all';
import './extensions/link-rel';
import './extensions/project-prompts';
import './extensions/saved-layout-sync';
// After the sync, so it wraps it and comes first in the settings.
import './extensions/gallery-status';
import './extensions/saved-layout-editor';
import './extensions/stretch-for-saved-only';
import './store';
import './components/dropdown';

import { registerBlockCollection } from '@wordpress/blocks';

import { ReactComponent as ElementIcon } from '../assets/admin/images/icon-gutenberg.svg';

const { plugin_name: pluginName } = window.VPGutenbergVariables;

// Collection.
registerBlockCollection('visual-portfolio', {
	title: pluginName,
	icon: <ElementIcon width="20" height="20" />,
});
