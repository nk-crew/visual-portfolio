import $ from 'jquery';

import {
	connectPreviewFrame,
	resolveTargetOrigin,
} from '../../js/_preview-frame';

const { vc } = window;

// Matches the previews of the block editor and Elementor.
const PREVIEW_RESIZE_INTERVAL = 400;

// Frame element -> connection handle. WPBakery drops the frame of an element it
// renders again, and its connection goes with it.
const connections = new Map();

/**
 * Size a gallery preview to its content, and give it the width of its element.
 *
 * @param {HTMLIFrameElement} frame Preview frame.
 */
function connectPreview(frame) {
	const wrapper = frame.parentElement;
	const { ResizeObserver } = frame.ownerDocument.defaultView;
	let width;

	const connection = connectPreviewFrame(frame, {
		targetOrigin: resolveTargetOrigin(frame.src),
		applyInterval: PREVIEW_RESIZE_INTERVAL,
		onInit: sendWidth,
	});

	function sendWidth() {
		connection.sendMessage({ name: 'resize', width: wrapper.clientWidth });
	}

	// Width only: the height of the wrapper follows the frame, and answering it
	// would lay the gallery out again.
	const observer = new ResizeObserver(() => {
		if (width !== wrapper.clientWidth) {
			width = wrapper.clientWidth;
			sendWidth();
		}
	});

	observer.observe(wrapper);

	connections.set(frame, {
		destroy() {
			observer.disconnect();
			connection.destroy();
		},
	});
}

function connectPreviews() {
	// The backend editor sends the same events and has no page to look in.
	if (!vc.$frame) {
		return;
	}

	connections.forEach((connection, frame) => {
		if (!frame.isConnected) {
			connection.destroy();
			connections.delete(frame);
		}
	});

	vc.$frame[0].contentDocument
		.querySelectorAll('.visual-portfolio-vc-preview > iframe')
		.forEach((frame) => {
			if (!connections.has(frame)) {
				connectPreview(frame);
			}
		});
}

$(() => {
	// shortcode frontend editor
	if (typeof vc !== 'undefined') {
		// on shortcode add and update events
		vc.events.on('shortcodes:add shortcodeView:updated', (e) => {
			if (e.settings.base !== 'visual_portfolio') {
				return;
			}

			const wnd = vc.$frame[0].contentWindow;
			const jQframe = wnd ? wnd.jQuery : false;

			if (jQframe) {
				const $vp = jQframe(e.view.el).children('.vp-portfolio');
				if ($vp.length && typeof $vp.vpf !== 'undefined') {
					$vp.vpf();
				}
			}
		});

		vc.events.on(
			'shortcodeView:ready shortcodeView:updated',
			connectPreviews
		);

		// The page may be ready before this script, and its events are gone then.
		connectPreviews();
	}
});
