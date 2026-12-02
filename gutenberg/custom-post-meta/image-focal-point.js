import { compose, withInstanceId } from '@wordpress/compose';
import { withDispatch, withSelect } from '@wordpress/data';
import { addFilter } from '@wordpress/hooks';
import { __, sprintf } from '@wordpress/i18n';

import FocalPointControl, {
	hasCustomFocalPointValue,
	normalizeFocalPointValue,
} from '../components/focal-point-control';

/**
 * Component
 *
 * @param {Object} props Component props.
 * @return {JSX.Element|null} Component output.
 */
function VpImageFocalPointComponent(props) {
	const { featuredImageId, focalPointValue, updateMeta } = props;

	if (!featuredImageId) {
		return null;
	}

	const focalPoint = normalizeFocalPointValue(focalPointValue);

	return (
		<FocalPointControl
			value={focalPoint}
			defaultExpanded={hasCustomFocalPointValue(focalPoint)}
			description={sprintf(
				// translators: %s: Plugin name.
				__(
					'Focal point will be used in %s layouts only:',
					'visual-portfolio'
				),
				window.VPGutenbergMetaVariables.plugin_name
			)}
			onChange={(nextValue) => {
				updateMeta('_vp_image_focal_point', nextValue);
			}}
		/>
	);
}

const VpImageFocalPoint = compose([
	withSelect((select) => {
		const { getEditedPostAttribute } = select('core/editor');

		const featuredImageId = getEditedPostAttribute('featured_media');
		const meta = getEditedPostAttribute('meta') || {};

		return {
			featuredImageId,
			focalPointValue: meta._vp_image_focal_point,
		};
	}),
	withDispatch((dispatch) => ({
		updateMeta(name, val) {
			dispatch('core/editor').editPost({ meta: { [name]: val } });
		},
	})),
	withInstanceId,
])(VpImageFocalPointComponent);

addFilter(
	'editor.PostFeaturedImage',
	'vpf/post-featured-image-focal-point',
	(OriginalComponent) => (props) => (
		<>
			<OriginalComponent {...props} />
			<VpImageFocalPoint />
		</>
	)
);
