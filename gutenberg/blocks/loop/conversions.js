import { getLostSettings } from './legacy-transform';

// What loops of this editing session were made from, by client id. Kept out of
// the content: it only matters while the user can still go back.
const conversions = new Map();

/**
 * Remember what a legacy block was before it became a loop.
 *
 * The block switcher also converts for its preview. Those blocks never reach
 * the editor, so nothing asks for their record.
 *
 * @param {Object|Array} result          - converted block, or blocks.
 * @param {Object}       from            - the block it was.
 * @param {string}       from.name       - block name.
 * @param {Object}       from.attributes - block attributes.
 * @param {Object}       from.settings   - its settings, a Saved Layout's own for the block that shows one.
 * @return {Object|Array} the same result.
 */
export function recordConversion(result, { name, attributes, settings }) {
	const blocks = [].concat(result);

	blocks.forEach((block) => {
		if ('visual-portfolio/loop' === block.name) {
			conversions.set(block.clientId, {
				name,
				attributes,
				lost: getLostSettings(settings, blocks),
			});
		}
	});

	return result;
}

/**
 * What a loop was converted from in this session.
 *
 * @param {string} clientId - client id of the loop.
 * @return {Object|undefined} `{ name, attributes, lost }`.
 */
export function getConversion(clientId) {
	return conversions.get(clientId);
}

/**
 * Stop telling about a conversion.
 *
 * @param {string} clientId - client id of the loop.
 */
export function forgetConversion(clientId) {
	conversions.delete(clientId);
}
