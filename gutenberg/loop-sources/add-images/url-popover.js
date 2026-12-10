import { URLPopover } from '@wordpress/block-editor';
import {
	Button,
	__experimentalInputControl as InputControl,
	__experimentalInputControlSuffixWrapper as InputControlSuffixWrapper,
} from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { keyboardReturn } from '@wordpress/icons';

/**
 * The URL field of Insert from URL, the one core's media placeholder shows.
 *
 * @param {Object}   props             - component props.
 * @param {Element}  props.anchor      - element the popover points at.
 * @param {Function} props.onSelectURL - called with the URL typed in.
 * @param {Function} props.onClose     - called when the popover closes.
 * @return {Element} component.
 */
export default function UrlPopover({ anchor, onSelectURL, onClose }) {
	const [url, setUrl] = useState('');

	return (
		<URLPopover anchor={anchor} onClose={onClose}>
			<form
				className="block-editor-media-placeholder__url-input-form"
				onSubmit={(event) => {
					event.preventDefault();

					if (url) {
						onSelectURL(url);
						onClose();
					}
				}}
			>
				<InputControl
					__next40pxDefaultSize
					label={__('URL', 'visual-portfolio')}
					hideLabelFromVision
					placeholder={__('Paste or type URL', 'visual-portfolio')}
					value={url}
					onChange={(value) => setUrl(value || '')}
					suffix={
						<InputControlSuffixWrapper variant="control">
							<Button
								size="small"
								icon={keyboardReturn}
								label={__('Apply', 'visual-portfolio')}
								type="submit"
							/>
						</InputControlSuffixWrapper>
					}
				/>
			</form>
		</URLPopover>
	);
}
