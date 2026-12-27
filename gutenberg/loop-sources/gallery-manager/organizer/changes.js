import { getImageKey } from '../prepare-images';

/**
 * Put images together, in gallery order, before another one.
 *
 * @param {Array}              images    - gallery images.
 * @param {Set}                keys      - keys of the images to move.
 * @param {number|string|null} beforeKey - key of the image they go before, null for the end.
 * @return {Array} gallery images.
 */
export function moveImages(images, keys, beforeKey) {
	const isMoving = (image) => keys.has(getImageKey(image));
	const isStaying = (image) => !isMoving(image);
	const target =
		null === beforeKey
			? images.length
			: images.findIndex((image) => getImageKey(image) === beforeKey);

	return [
		...images.slice(0, target).filter(isStaying),
		...images.filter(isMoving),
		...images.slice(target).filter(isStaying),
	];
}

/**
 * Add a category to some images and take it off others.
 *
 * The other categories of an image, and their order, stay as they are.
 *
 * @param {Array}  images      - gallery images.
 * @param {Object} change      - the change.
 * @param {string} change.name - category.
 * @param {Set}    change.on   - keys of the images to add it to.
 * @param {Set}    change.off  - keys of the images to take it off.
 * @return {Array} gallery images.
 */
export function setCategory(images, { name, on, off }) {
	return images.map((image) => {
		const key = getImageKey(image);
		const categories = image.categories || [];
		const has = categories.includes(name);

		if (!has && on?.has(key)) {
			return { ...image, categories: [...categories, name] };
		}

		if (has && off?.has(key)) {
			return {
				...image,
				categories: categories.filter((item) => item !== name),
			};
		}

		return image;
	});
}

/**
 * The images of a selection that have a category.
 *
 * @param {Array}  images - gallery images.
 * @param {Set}    keys   - keys of the selected images.
 * @param {string} name   - category.
 * @return {Set} keys.
 */
export function getKeysWithCategory(images, keys, name) {
	return new Set(
		images
			.filter((image) => image.categories?.includes(name))
			.map(getImageKey)
			.filter((key) => keys.has(key))
	);
}

/**
 * How many images each category has, by name in alphabetical order.
 *
 * @param {Array} images - gallery images.
 * @return {Map} category to number of images.
 */
export function countCategories(images) {
	const counts = new Map();

	images.forEach((image) => {
		(image.categories || []).forEach((name) => {
			counts.set(name, (counts.get(name) || 0) + 1);
		});
	});

	return new Map([...counts].sort(([a], [b]) => compareCategories(a, b)));
}

export function compareCategories(a, b) {
	return a.localeCompare(b, undefined, { numeric: true });
}
