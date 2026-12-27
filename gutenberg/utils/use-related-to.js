/**
 * WordPress dependencies
 */
import { store as coreStore } from '@wordpress/core-data';
import { useSelect } from '@wordpress/data';
import { useMemo } from '@wordpress/element';

/**
 * The post a gallery of related posts is previewed on, for the endpoints.
 *
 * The categories are the ones chosen in the editor, saved or not. A template or
 * a synced pattern has no post to relate to, and the endpoints then list every
 * post.
 *
 * @param {string} queryType  - content source of the loop.
 * @param {Object} postsQuery - `postsQuery` of the loop.
 * @return {Object|undefined} `{ id, terms }`, the same object until it changes.
 */
export function useRelatedTo(queryType, postsQuery) {
	const isRelated = 'posts' === queryType && !!postsQuery?.relatedToCurrent;

	const post = useSelect(
		(select) => {
			const editor = select('core/editor');
			const type = isRelated && editor?.getCurrentPostType();
			const { getPostType, getTaxonomies } = select(coreStore);

			if (!type || !getPostType(type)?.viewable) {
				return '';
			}

			const terms = {};

			(getTaxonomies({ type, per_page: -1 }) || []).forEach(
				({ slug, rest_base: restBase, hierarchical }) => {
					const ids =
						hierarchical && editor.getEditedPostAttribute(restBase);

					if (ids) {
						terms[slug] = ids;
					}
				}
			);

			return JSON.stringify({ id: editor.getCurrentPostId(), terms });
		},
		[isRelated]
	);

	return useMemo(() => (post ? JSON.parse(post) : undefined), [post]);
}
