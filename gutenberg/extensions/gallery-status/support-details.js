import { store as blockEditorStore } from '@wordpress/block-editor';
import { Button, Flex, Modal, TextareaControl } from '@wordpress/components';
import { useCopyToClipboard } from '@wordpress/compose';
import { useDispatch, useSelect } from '@wordpress/data';
import { __ } from '@wordpress/i18n';
import { store as noticesStore } from '@wordpress/notices';

import { useLoopSource } from '../../loop-sources/registry';

const {
	plugin_version: pluginVersion,
	wp_version: wpVersion,
	block_theme: isBlockTheme,
	pro: isProPlugin,
} = window.VPGutenbergVariables;

const countImages = (count) => `${count} ${1 === count ? 'image' : 'images'}`;

/**
 * What support needs to know about a gallery.
 *
 * In English whatever the language of the editor, as support reads it. It
 * names kinds, counts and codes alone: no titles, addresses, ids or people.
 *
 * @param {Object}      args          - what is known.
 * @param {Object}      args.block    - block props.
 * @param {Object|null} args.template - attributes of the loop's item template.
 * @param {Array}       args.problems - from `useProblems()`.
 * @param {Object|null} args.check    - answer of the site, null when it gave none.
 * @param {boolean}     args.isKnown  - whether the editor has the source.
 * @return {string} text.
 */
function getDetails({ block, template, problems, check, isKnown }) {
	const { queryType, baseQuery, postsQuery, imagesQuery, savedLayout } =
		block.attributes;
	const isLoop = 'visual-portfolio/loop' === block.name;
	const images = imagesQuery?.images || [];
	const withId = images.filter((image) => image.id).length;
	const notChecked = ['page cache', 'CDN', 'image files on the server'];
	const lines = [
		`Visual Portfolio ${pluginVersion}, Pro ${isProPlugin ? 'active' : 'not active'}`,
		`WordPress ${wpVersion}, ${isBlockTheme ? 'block' : 'classic'} theme`,
		'',
	];

	if (isLoop) {
		lines.push('Block: Gallery Loop');

		if ('images' === queryType) {
			lines.push(
				`Source: images, ${images.length} in the gallery, ${images.length - withId} from a URL`
			);
		} else if ('posts' === queryType) {
			lines.push(`Source: posts, ${postsQuery?.source || 'portfolio'}`);
		} else {
			lines.push(`Source: ${queryType || 'not chosen'}`);
		}

		if (template) {
			lines.push(`Layout: ${template.layoutType}`);
		}

		lines.push(
			`Items per page: ${-1 === baseQuery?.perPage ? 'all' : baseQuery?.perPage}`,
			`Synced with a Saved Layout: ${savedLayout?.id ? 'yes' : 'no'}`
		);
	} else {
		lines.push(
			'Block: Saved Layout (Legacy)',
			`Saved Layout: ${check?.layout?.status || (block.attributes.id ? 'not known' : 'not chosen')}`
		);
	}

	const found = problems.map((problem) => {
		switch (problem.id) {
			case 'missing':
				return `${countImages(problem.images.length)} not in the Media Library`;
			case 'hidden':
				return `${countImages(problem.images.length)} this user may not read`;
			case 'source':
				return 'No active plugin provides the source';
			case 'preview':
				return `Preview request failed: ${problem.code || 'no code'}`;
			case 'layout':
				return `Saved Layout not public: ${problem.layout.status}`;
			default:
				return 'Converted from a legacy block in this session';
		}
	});

	if (isLoop && 'images' === queryType && withId && !check) {
		notChecked.unshift('images in the Media Library');
	}

	if (isLoop && queryType && !isKnown && !check) {
		notChecked.unshift('whether a plugin provides the source');
	}

	lines.push(
		'',
		'Found:',
		...(found.length ? found : ['nothing']).map((line) => `- ${line}`),
		'',
		`Not checked: ${notChecked.join(', ')}`
	);

	return lines.join('\n');
}

/**
 * The summary to paste into a support request.
 *
 * @param {Object}      props          - component props.
 * @param {Object}      props.block    - block props.
 * @param {Array}       props.problems - from `useProblems()`.
 * @param {Object|null} props.check    - answer of the site.
 * @param {Function}    props.onClose  - close the window.
 * @return {Element} component.
 */
export default function SupportDetails({ block, problems, check, onClose }) {
	const { createSuccessNotice } = useDispatch(noticesStore);
	const template = useSelect(
		(select) =>
			select(blockEditorStore)
				.getBlocks(block.clientId)
				.find(({ name }) => 'visual-portfolio/item-template' === name)
				?.attributes || null,
		[block.clientId]
	);
	const isKnown = !!useLoopSource(block.attributes.queryType);
	const text = getDetails({ block, template, problems, check, isKnown });
	const copyRef = useCopyToClipboard(text, () => {
		onClose();
		createSuccessNotice(__('Support details copied.', 'visual-portfolio'), {
			type: 'snackbar',
		});
	});

	return (
		<Modal
			title={__('Support details', 'visual-portfolio')}
			size="medium"
			onRequestClose={onClose}
		>
			<p>
				{__(
					'Paste this into your support request. It has no titles, links, names or site address.',
					'visual-portfolio'
				)}
			</p>
			<TextareaControl
				__nextHasNoMarginBottom
				className="vpf-gallery-status__details"
				label={__('Support details', 'visual-portfolio')}
				hideLabelFromVision
				value={text}
				rows={text.split('\n').length}
				readOnly
				onChange={() => {}}
			/>
			<Flex justify="flex-end" style={{ marginTop: 24 }}>
				<Button
					__next40pxDefaultSize
					variant="tertiary"
					onClick={onClose}
				>
					{__('Cancel', 'visual-portfolio')}
				</Button>
				<Button __next40pxDefaultSize variant="primary" ref={copyRef}>
					{__('Copy', 'visual-portfolio')}
				</Button>
			</Flex>
		</Modal>
	);
}
