/**
 * WordPress dependencies
 */
import apiFetch from '@wordpress/api-fetch';
import { useInstanceId } from '@wordpress/compose';
import { useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { addAction, removeAction } from '@wordpress/hooks';
import { __ } from '@wordpress/i18n';

/**
 * Internal dependencies
 */
import { useRelatedTo } from './use-related-to';

const pendingLoopItems = new Map();

// The latest answers by request, for a loop drawn again: a layout list closed
// and opened shows its previews at once rather than as shapes.
const knownAnswers = new Map();
const KNOWN_ANSWERS_MAX = 10;

const SETTLE_DELAY = 500;
const MAX_WAIT = 1000;

function fetchLoopItems(data) {
	const options = {
		path: '/visual-portfolio/v1/get_loop_items/',
		method: 'POST',
		data,
	};

	if (data.fresh) {
		return apiFetch(options);
	}

	const body = JSON.stringify(data);
	let request = pendingLoopItems.get(body);

	if (!request) {
		request = apiFetch(options).finally(() =>
			pendingLoopItems.delete(body)
		);
		pendingLoopItems.set(body, request);
	}

	return request;
}

function rememberAnswer(data, answer) {
	const key = JSON.stringify(data);

	knownAnswers.delete(key);
	knownAnswers.set(key, answer);

	if (knownAnswers.size > KNOWN_ANSWERS_MAX) {
		knownAnswers.delete(knownAnswers.keys().next().value);
	}
}

/**
 * The query of the loop a block sits in, as `useLoopItems` takes it.
 *
 * A pattern chooser hands its own source down through `vp/previewQuery`, so
 * every pattern is previewed with the gallery the user has already picked
 * rather than with whatever the pattern was written against. It is the
 * mechanic the core Query block uses for `previewPostType`: plain block
 * context, injected around the list and never declared by any parent.
 *
 * Memoised on the attribute identities, so a gallery with hundreds of images
 * is not rebuilt on every render.
 *
 * @param {Object} context - block context.
 * @return {Object} query.
 */
export function useLoopQuery(context) {
	const {
		'vp/queryType': queryType,
		'vp/baseQuery': baseQuery,
		'vp/postsQuery': postsQuery,
		'vp/imagesQuery': imagesQuery,
		// Where a third-party source keeps its settings. Without it the
		// preview asks for a source it gives no options to.
		'vp/sourceQuery': sourceQuery,
		'vp/previewQuery': previewQuery,
	} = context;

	return useMemo(
		() =>
			previewQuery || {
				queryType,
				baseQuery: { perPage: baseQuery?.perPage },
				postsQuery,
				imagesQuery,
				sourceQuery,
			},
		[
			previewQuery,
			queryType,
			baseQuery?.perPage,
			postsQuery,
			imagesQuery,
			sourceQuery,
		]
	);
}

/**
 * The items of a loop, as the page would draw them.
 *
 * Items are resolved on the server for every source alike - titles, category
 * links, ordering and the Pro sources are all query logic, and duplicating any
 * of it here is what broke the first take on the item template. The answers are
 * cached there too, so two blocks of a loop asking the same question cost one
 * query.
 *
 * The items are asked again when `vpf.loopItems.refresh` fires, for a source
 * whose items change on the server while the query stays the same, like a
 * social feed finishing its first sync.
 *
 * @param {Object} query - what the endpoint needs, memoised by the caller: its identity is what triggers a request.
 * @return {Object} `{ items, foundItems, isLoading, isFirstLoad, answeredQuery, error }`. The last answer stays while the next one loads; `answeredQuery` is the query it answers, and `error` the `{ message, code }` of a latest request that failed.
 */
export function useLoopItems(query) {
	const relatedTo = useRelatedTo(query.queryType, query.postsQuery);
	const data = useMemo(() => ({ ...query, relatedTo }), [query, relatedTo]);
	const [answer, setAnswer] = useState(() => {
		const known = knownAnswers.get(JSON.stringify(data));

		return known ? { ...known, query } : null;
	});
	const [error, setError] = useState(null);
	const [isLoading, setIsLoading] = useState(!answer);
	const [refreshes, setRefreshes] = useState(0);
	const answeredRefreshes = useRef(0);
	const isMounted = useRef(true);
	const sent = useRef(0);
	const shown = useRef(0);
	const changedAt = useRef(null);
	const answeredData = useRef(answer ? data : null);
	const instanceId = useInstanceId(useLoopItems);

	useEffect(() => {
		isMounted.current = true;

		return () => {
			isMounted.current = false;
		};
	}, []);

	useEffect(() => {
		const namespace = `visual-portfolio/loop-items-${instanceId}`;

		addAction('vpf.loopItems.refresh', namespace, () =>
			setRefreshes((count) => count + 1)
		);

		return () => removeAction('vpf.loopItems.refresh', namespace);
	}, [instanceId]);

	useEffect(() => {
		const fresh = refreshes !== answeredRefreshes.current;

		// A known answer is asked again too, but there is nothing to wait for.
		if (fresh || answeredData.current !== data) {
			setIsLoading(true);
		}

		answeredRefreshes.current = refreshes;

		// Settings are usually changed in bursts - only ask once they settle.
		// A gallery that never settles, such as one that photos keep landing
		// in while they upload, is asked anyway once a second, and the answer
		// for each step is shown, so the photos appear as they arrive.
		changedAt.current ??= Date.now();

		const timeout = setTimeout(
			() => {
				const number = ++sent.current;
				changedAt.current = null;

				const isLatest = () =>
					number === sent.current && null === changedAt.current;

				fetchLoopItems(fresh ? { ...data, fresh: true } : data)
					.then((response) => {
						if (!isMounted.current || number < shown.current) {
							return;
						}

						shown.current = number;
						answeredData.current = data;
						setError(null);
						setAnswer({
							...(response?.success ? response.response : {}),
							query,
						});

						if (response?.success) {
							rememberAnswer(data, response.response);
						}

						if (isLatest()) {
							setIsLoading(false);
						}
					})
					.catch((reason) => {
						if (isMounted.current && isLatest()) {
							// An answer to an older question is no
							// longer the latest one either.
							shown.current = number;
							setAnswer((current) => current || { query });
							setError({
								message:
									reason?.message ||
									__(
										'The request was refused.',
										'visual-portfolio'
									),
								// A firewall may answer with a page of its own,
								// which leaves no status to read.
								code:
									reason?.data?.status ||
									reason?.code ||
									reason?.error_code ||
									'',
							});
							setIsLoading(false);
						}

						// eslint-disable-next-line no-console
						console.error('Error fetching gallery items:', reason);
					});
			},
			Math.min(
				SETTLE_DELAY,
				Math.max(0, changedAt.current + MAX_WAIT - Date.now())
			)
		);

		return () => clearTimeout(timeout);
	}, [query, data, refreshes]);

	return {
		items: answer?.items || [],
		foundItems: answer?.found_items ?? null,
		isLoading,
		isFirstLoad: isLoading && !answer,
		answeredQuery: answer?.query,
		error,
	};
}
