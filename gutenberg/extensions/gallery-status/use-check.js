import apiFetch from '@wordpress/api-fetch';
import { useEffect, useMemo, useRef, useState } from '@wordpress/element';

// Answers of this editing session, so a gallery selected again shows its
// status at once while the site is asked anew.
const answers = new Map();

/**
 * What the site knows about the things a gallery points at.
 *
 * Asked again when the user returns to the tab, since a Saved Layout is
 * published and a plugin is activated in another one.
 *
 * @param {Object} what          - what to check; nothing is asked when it is empty.
 * @param {Array}  [what.images] - attachment ids.
 * @param {string} [what.source] - content source.
 * @param {number} [what.layout] - Saved Layout id.
 * @return {Object|null} answer of the `check_gallery` route, null until it is known.
 */
export function useCheck({ images, source, layout }) {
	const question = useMemo(
		() =>
			images?.length || source || layout
				? JSON.stringify({ images, source, layout })
				: '',
		[images, source, layout]
	);
	const [answer, setAnswer] = useState(() => ({
		question,
		value: answers.get(question) || null,
	}));
	const [returns, setReturns] = useState(0);
	const asked = useRef(false);

	useEffect(() => {
		const onChange = () =>
			!document.hidden && setReturns((count) => count + 1);

		document.addEventListener('visibilitychange', onChange);

		return () => document.removeEventListener('visibilitychange', onChange);
	}, []);

	useEffect(() => {
		if (!question) {
			return undefined;
		}

		let cancelled = false;

		const send = () =>
			apiFetch({
				path: '/visual-portfolio/v1/check_gallery/',
				method: 'POST',
				data: JSON.parse(question),
			})
				.then(({ response }) => {
					answers.set(question, response);

					if (!cancelled) {
						setAnswer({ question, value: response });
					}
				})
				// Without an answer nothing is known, so nothing is said.
				.catch(() => {});

		// Photos of an import land one after another.
		const timeout = setTimeout(send, asked.current ? 300 : 0);
		asked.current = true;

		return () => {
			cancelled = true;
			clearTimeout(timeout);
		};
	}, [question, returns]);

	// The answer about the images stays while they change: the ids it names
	// are looked up among those the gallery has now.
	if (!answer.value || !question) {
		return null;
	}

	return answer.question === question || images ? answer.value : null;
}
