/**
 * WordPress dependencies
 */
import { InspectorControls, useBlockProps } from '@wordpress/block-editor';
import { RangeControl, TextControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

/**
 * Internal dependencies
 */
import {
	ControlPanel,
	ShowOnHoverControl,
	useControlPlacement,
} from '../../utils/carousel-controls';
import { useLoopOrphanWarning } from '../../utils/loop-orphan-warning';
import { useLoopItems, useLoopQuery } from '../../utils/use-loop-items';
import metadata from './block.json';

// The shape of the control while there are no items to draw it with.
const PLACEHOLDERS = Array.from({ length: 5 }, () => null);

export default function CarouselThumbnailsEdit({
	attributes,
	setAttributes,
	context,
	clientId,
}) {
	const { sizeSlug, showOnHover, thumbHeight, aspectRatio } = attributes;

	useLoopOrphanWarning(metadata.name, context);

	const { isOverlay, isInRow } = useControlPlacement(clientId);
	const { items } = useLoopItems(useLoopQuery(context));

	const blockProps = useBlockProps({
		className:
			`vp-block-loop-carousel-thumbnails ${showOnHover ? 'is-shown-on-hover' : ''}`.trim(),
	});

	const style = {
		...blockProps.style,
		'--vp-carousel-thumb-height': `${thumbHeight}px`,
		'--vp-carousel-thumb-ratio': aspectRatio || '1',
	};

	return (
		<>
			<InspectorControls>
				<ControlPanel title={__('Thumbnails', 'visual-portfolio')}>
					<RangeControl
						label={__('Height', 'visual-portfolio')}
						value={thumbHeight}
						onChange={(value) =>
							setAttributes({ thumbHeight: value ?? 72 })
						}
						min={24}
						max={200}
					/>
					<TextControl
						label={__('Aspect ratio', 'visual-portfolio')}
						help={__(
							'The shape of one thumbnail, written the way CSS writes it: 1, 4/3, 16/9.',
							'visual-portfolio'
						)}
						value={aspectRatio}
						onChange={(value) =>
							setAttributes({ aspectRatio: value })
						}
					/>
					{isOverlay && !isInRow ? (
						<ShowOnHoverControl
							value={showOnHover}
							onChange={(value) =>
								setAttributes({ showOnHover: value })
							}
						/>
					) : null}
				</ControlPanel>
			</InspectorControls>
			<div {...blockProps} style={style}>
				{(items.length ? items : PLACEHOLDERS).map((item, index) => {
					const url =
						item?.imageSizes?.[sizeSlug] || item?.itemImgUrl;

					return (
						<span
							key={index}
							className={`vp-block-loop-carousel-thumb${url ? '' : ' is-placeholder'}`}
							aria-current={0 === index ? 'true' : 'false'}
						>
							{url ? (
								<img src={url} alt="" loading="lazy" />
							) : null}
						</span>
					);
				})}
			</div>
		</>
	);
}
