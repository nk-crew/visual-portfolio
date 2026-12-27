import { store as blockEditorStore } from '@wordpress/block-editor';
import { useSelect } from '@wordpress/data';
import { useMemo } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import { getConversion } from '../../blocks/loop/conversions';
import { useLoopSource } from '../../loop-sources/registry';
import { useCheck } from './use-check';

const { pro: isProPlugin } = window.VPGutenbergVariables;

const NO_IMAGES = [];

/**
 * Attachment id of a gallery image, 0 for one inserted from a URL.
 *
 * @param {Object} image - gallery image.
 * @return {number} id.
 */
const getId = (image) => parseInt(image.id, 10) || 0;

/**
 * Title of the problem with a Saved Layout, when it has one.
 *
 * @param {Object|null} layout - `layout` of the check.
 * @return {string|null} title.
 */
function getLayoutTitle(layout) {
	switch (layout?.status) {
		case undefined:
		case 'publish':
			return null;
		case 'missing':
			return __('Saved Layout not found', 'visual-portfolio');
		case 'trash':
			return __('Saved Layout is in the trash', 'visual-portfolio');
		default:
			return __('Saved Layout is not published', 'visual-portfolio');
	}
}

/**
 * What is wrong with a gallery, as far as the editor can establish it.
 *
 * Every entry follows from an answer of this site. A guess, such as a cache in
 * the way, never becomes one.
 *
 * @param {Object} props            - block props.
 * @param {string} props.name       - block name.
 * @param {string} props.clientId   - client id.
 * @param {Object} props.attributes - block attributes.
 * @param {Object} preview          - `{ error, isLoading }` of the preview.
 * @return {{ problems: Array, check: Object|null }} problems, each `{ id, status, title }` with what its text needs, and the answer they rest on.
 */
export function useProblems({ name, clientId, attributes }, preview) {
	const isLoop = 'visual-portfolio/loop' === name;
	const { queryType, imagesQuery, id, startLayout } = attributes;

	// A gallery that is still being set up has nothing to go wrong.
	const isSetUp = useSelect(
		(select) =>
			!isLoop ||
			(!startLayout &&
				!!select(blockEditorStore).getBlockCount(clientId)),
		[isLoop, clientId, startLayout]
	);
	const source = useLoopSource(queryType);

	// Without Pro its sources are registered to advertise them alone.
	const isProSourceOff = !!source?.isPro && !isProPlugin;
	const images =
		isLoop && isSetUp && 'images' === queryType
			? imagesQuery?.images || NO_IMAGES
			: NO_IMAGES;
	const imageIds = useMemo(
		() => [...new Set(images.map(getId))].filter(Boolean),
		[images]
	);

	const check = useCheck({
		images: imageIds.length ? imageIds : undefined,
		source:
			isLoop && isSetUp && queryType && (!source || isProSourceOff)
				? queryType
				: undefined,
		layout: isLoop ? undefined : parseInt(id, 10) || undefined,
	});

	const problems = [];
	const conversion = isLoop && getConversion(clientId);
	const layoutTitle = getLayoutTitle(check?.layout);

	if (layoutTitle) {
		problems.push({
			id: 'layout',
			status: 'warning',
			title: layoutTitle,
			layout: check.layout,
		});
	}

	if (
		// Pro may have been activated in another tab since.
		(isLoop && isSetUp && isProSourceOff && true !== check?.source) ||
		(!source && false === check?.source)
	) {
		problems.push({
			id: 'source',
			status: 'warning',
			title: __('Source is not available', 'visual-portfolio'),
			proSource: source?.title,
		});
	}

	if (preview?.error) {
		problems.push({
			id: 'preview',
			status: 'error',
			title: __('Preview did not load', 'visual-portfolio'),
			code: preview.error.code,
			isLoading: preview.isLoading,
		});
	}

	const missing = images.filter((image) =>
		check?.missing.includes(getId(image))
	);
	const hidden = images.filter((image) =>
		check?.hidden.includes(getId(image))
	);

	if (missing.length) {
		problems.push({
			id: 'missing',
			status: 'warning',
			title: sprintf(
				// translators: %d: number of images.
				_n(
					'%d missing image',
					'%d missing images',
					missing.length,
					'visual-portfolio'
				),
				missing.length
			),
			images: missing,
		});
	}

	if (hidden.length) {
		problems.push({
			id: 'hidden',
			status: 'info',
			title: sprintf(
				// translators: %d: number of images.
				_n(
					'%d image hidden from you',
					'%d images hidden from you',
					hidden.length,
					'visual-portfolio'
				),
				hidden.length
			),
			images: hidden,
		});
	}

	// A legacy block that took everything along leaves nothing to say. A Saved
	// Layout always loses its link to the gallery.
	const isFromLayout = 'visual-portfolio/saved' === conversion?.name;

	if (conversion && (isFromLayout || conversion.lost.length)) {
		problems.push({
			id: 'conversion',
			status: 'info',
			title: isFromLayout
				? __('Saved Layout converted', 'visual-portfolio')
				: __('Legacy block converted', 'visual-portfolio'),
			conversion,
			isFromLayout,
		});
	}

	return { problems, check };
}
