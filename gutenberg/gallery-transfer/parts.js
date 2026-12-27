import { useEffect, useRef } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

const MAX_NOTES = 50;

/**
 * A file size in words.
 *
 * @param {number} bytes - size.
 * @return {string} text.
 */
export function formatBytes(bytes) {
	const megabytes = bytes / 1024 / 1024;
	const format = (value, digits) =>
		value.toLocaleString(undefined, { maximumFractionDigits: digits });

	if (megabytes >= 1000) {
		return sprintf(
			// translators: %s - number of gigabytes.
			__('%s GB', 'visual-portfolio'),
			format(megabytes / 1024, 1)
		);
	}

	return megabytes >= 1
		? sprintf(
				// translators: %s - number of megabytes.
				__('%s MB', 'visual-portfolio'),
				format(megabytes, megabytes < 10 ? 1 : 0)
			)
		: sprintf(
				// translators: %s - number of kilobytes.
				__('%s KB', 'visual-portfolio'),
				format(Math.max(1, bytes / 1024), 0)
			);
}

/**
 * Keep the focus in a dialog when the button that was pressed is gone with its
 * step.
 *
 * @param {string} step - step of the dialog.
 * @return {Object} ref of an element that takes the focus.
 */
export function useStepFocus(step) {
	const content = useRef();

	useEffect(() => {
		if (!content.current?.ownerDocument.hasFocus()) {
			return;
		}

		const { activeElement, body } = content.current.ownerDocument;

		if (activeElement === body) {
			content.current.focus();
		}
	}, [step]);

	return content;
}

/**
 * Things to know about a file, each a line and, below it, what it means.
 *
 * @param {Object} props       - component props.
 * @param {Array}  props.items - `{ key, title, text }`.
 * @return {Element|null} component.
 */
export function Notes({ items }) {
	return items.length ? (
		<ul className="vpf-transfer-notes">
			{items.slice(0, MAX_NOTES).map(({ key, title, text }) => (
				<li key={key}>
					<strong>{title}</strong>
					{text && <span>{text}</span>}
				</li>
			))}
			{items.length > MAX_NOTES && (
				<li>
					{sprintf(
						// translators: %s - number of files not listed.
						_n(
							'And %s more.',
							'And %s more.',
							items.length - MAX_NOTES,
							'visual-portfolio'
						),
						(items.length - MAX_NOTES).toLocaleString()
					)}
				</li>
			)}
		</ul>
	) : null;
}
