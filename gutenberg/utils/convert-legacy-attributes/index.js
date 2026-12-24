import { select } from '@wordpress/data';

import metadata from '../../blocks/loop/block.json';
import { LOOP_SOURCES_STORE } from '../../store/loop-sources';
import settings from './settings.json';

// Attributes with a legacy option of their own. `settings.json` maps the ones
// inside the query groups, for this file and for the PHP twin.
const DIRECT_MAPPINGS = {
	queryType: 'content_source',
	blockId: 'block_id',
};

// Value transformations for attributes that need different values
const VALUE_TRANSFORMATIONS = {
	// Modern value -> Legacy value
	modernToLegacy: {
		queryType: {
			posts: 'post-based',
		},
	},
	// Legacy value -> Modern value
	legacyToModern: {
		content_source: {
			'post-based': 'posts',
		},
	},
};

// Default structures for modern attributes, without the settings no legacy
// control has: an absent one of those stays absent.
const MODERN_DEFAULTS = Object.fromEntries(
	['baseQuery', 'postsQuery', 'imagesQuery', 'sourceQuery'].map((group) => [
		group,
		Object.fromEntries(
			Object.entries(metadata.attributes[group].default).filter(
				([name]) => !settings[`${group}.${name}`]?.loopOnly
			)
		),
	])
);

// Helper functions
function getNestedValue(obj, path) {
	return path.split('.').reduce((current, key) => current?.[key], obj);
}

function setNestedValue(obj, path, value) {
	const keys = path.split('.');
	const lastKey = keys.pop();
	const target = keys.reduce((current, key) => {
		if (!current[key]) {
			current[key] = {};
		}
		return current[key];
	}, obj);
	target[lastKey] = value;
}

/**
 * Convert modern attributes to legacy format
 *
 * @param {Object}  modernAttributes - Modern attributes object.
 * @param {boolean} includeDefaults  - Whether to include default structure for unset values.
 * @return {Object} Legacy attributes object.
 */
function convertModernToLegacy(modernAttributes, includeDefaults = false) {
	const legacy = {};

	// Merge with defaults if includeDefaults is true.
	let attributesToConvert = modernAttributes;
	if (includeDefaults) {
		attributesToConvert = {};
		// Deep merge defaults with provided attributes
		Object.entries(MODERN_DEFAULTS).forEach(([key, defaultValue]) => {
			attributesToConvert[key] = {
				...defaultValue,
				...modernAttributes[key],
			};
		});
		// Add any additional keys from modernAttributes that aren't in defaults
		Object.keys(modernAttributes).forEach((key) => {
			if (!MODERN_DEFAULTS[key]) {
				attributesToConvert[key] = modernAttributes[key];
			}
		});
	}

	// Handle direct mappings
	Object.entries(DIRECT_MAPPINGS).forEach(([modernKey, legacyKey]) => {
		if (attributesToConvert[modernKey] !== undefined) {
			let value = attributesToConvert[modernKey];

			// Apply value transformation if needed
			if (VALUE_TRANSFORMATIONS.modernToLegacy[modernKey]) {
				value =
					VALUE_TRANSFORMATIONS.modernToLegacy[modernKey][value] ||
					value;
			}

			legacy[legacyKey] = value;
		}
	});

	// Handle nested mappings
	Object.entries(settings).forEach(([modernPath, { option }]) => {
		const value = getNestedValue(attributesToConvert, modernPath);
		if (value !== undefined) {
			legacy[option] = value;
		}
	});

	// The JS twin of the `vpf_convert_loop_source_attributes` PHP filter: a
	// third-party source keeps its settings in the free-form `sourceQuery`, and
	// only the source knows which legacy options they stand for.
	const source = select(LOOP_SOURCES_STORE).getSource(
		attributesToConvert.queryType
	);

	if (source?.mapToLegacy) {
		Object.assign(
			legacy,
			source.mapToLegacy(attributesToConvert.sourceQuery || {})
		);
	}

	return legacy;
}

/**
 * Convert legacy attributes to modern format
 *
 * @param {Object}  legacyAttributes - Legacy attributes object.
 * @param {boolean} includeDefaults  - Whether to include default structure for unset values.
 * @return {Object} Modern attributes object.
 */
function convertLegacyToModern(legacyAttributes, includeDefaults = false) {
	const modern = {};

	// Set default structure only if includeDefaults is true.
	if (includeDefaults) {
		Object.entries(MODERN_DEFAULTS).forEach(([key, defaultValue]) => {
			modern[key] = { ...defaultValue };
		});
	}

	// Handle direct mappings (reverse)
	Object.entries(DIRECT_MAPPINGS).forEach(([modernKey, legacyKey]) => {
		if (legacyAttributes[legacyKey] !== undefined) {
			let value = legacyAttributes[legacyKey];

			// Apply value transformation if needed
			if (VALUE_TRANSFORMATIONS.legacyToModern[legacyKey]) {
				value =
					VALUE_TRANSFORMATIONS.legacyToModern[legacyKey][value] ||
					value;
			}

			modern[modernKey] = value;
		}
	});

	// Handle nested mappings (reverse)
	Object.entries(settings).forEach(([modernPath, { option }]) => {
		if (legacyAttributes[option] !== undefined) {
			setNestedValue(modern, modernPath, legacyAttributes[option]);
		}
	});

	return modern;
}

// Export functions
export { convertLegacyToModern, convertModernToLegacy };
