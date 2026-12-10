import { __ } from '@wordpress/i18n';

import { ReactComponent as BlockIcon } from '../../block-icons/visual-portfolio.svg';
import registerLoopBlock from '../../utils/register-loop-block';
import metadata from './block.json';
import edit from './edit';
import save from './save';
import transforms from './transforms';
import variations from './variations';

const { name } = metadata;

const icon = {
	foreground: '#2540CC',
	src: <BlockIcon width="20" height="20" />,
};

// The loop itself in the inserter, wide as its other entries are. It is active,
// so the editor counts its use, and an active entry needs a title and an icon:
// the options menu of an inner block reads both from it alone.
const defaultEntry = {
	name: 'gallery',
	title: __('Gallery Loop', 'visual-portfolio'),
	icon,
	isDefault: true,
	scope: ['inserter'],
	attributes: { align: 'wide' },
	isActive: ({ startLayout }) => !startLayout,
};

const settings = {
	...metadata,
	icon,
	edit,
	save,
	transforms,
	variations: [defaultEntry, ...variations],
};

registerLoopBlock(name, settings);
