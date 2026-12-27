import { __ } from '@wordpress/i18n';

export const ORDER_BY_OPTIONS = [
	{ value: 'default', label: __('Manual', 'visual-portfolio') },
	{ value: 'title', label: __('Item Title', 'visual-portfolio') },
	{ value: 'description', label: __('Item Description', 'visual-portfolio') },
	{ value: 'image_title', label: __('Image Title', 'visual-portfolio') },
	{ value: 'image_caption', label: __('Image Caption', 'visual-portfolio') },
	{ value: 'image_alt', label: __('Image Alt', 'visual-portfolio') },
	{
		value: 'image_description',
		label: __('Image Description', 'visual-portfolio'),
	},
	{ value: 'date', label: __('Image Uploaded', 'visual-portfolio') },
	{ value: 'rand', label: __('Random', 'visual-portfolio') },
];
