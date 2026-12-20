import { getFixturePath } from './fixture-path';

const imageFiles = [
	'image-800x600.png',
	'image-1920x1080.jpeg',
	'image-3840x2160.jpeg',
	'image-300x200.jpeg',
	'image-2000x2000.jpeg',
];

/**
 * Create regular posts with images for testing posts-based galleries
 *
 * @param {Object} params              - Parameters for creating posts
 * @param {Object} params.requestUtils - WordPress REST API utilities
 * @param {number} params.count        - Number of posts to create (default: 5)
 * @param {Array}  params.categories   - Categories to assign to posts
 * @return {Array} Array of created post IDs
 */
export async function createRegularPosts({
	requestUtils,
	count = 5,
	categories = [],
}) {
	const postIds = [];

	// Create categories if provided
	const categoryIds = [];
	for (const categoryName of categories) {
		const slug = categoryName.toLowerCase().replace(/\s+/g, '-');

		try {
			const category = await requestUtils.rest({
				path: '/wp/v2/categories',
				method: 'POST',
				data: { name: categoryName, slug },
			});
			categoryIds.push(category.id);
		} catch (_error) {
			// Category might already exist. The query has to go through
			// `params`: the REST root URL already carries a query string, so a
			// `?` in the path ends up inside the `rest_route` parameter.
			const existingCategories = await requestUtils.rest({
				path: '/wp/v2/categories',
				params: { slug },
			});
			if (existingCategories && existingCategories.length > 0) {
				categoryIds.push(existingCategories[0].id);
			}
		}
	}

	// Create regular posts
	for (let i = 0; i < count; i++) {
		const postNumber = i + 1;
		const postData = {
			title: `Test Blog Post ${postNumber}`,
			content: `This is test blog post number ${postNumber}. It contains sample content for testing Visual Portfolio plugin with regular posts.`,
			status: 'publish',
			excerpt: `Short description for blog post ${postNumber}`,
		};

		// Add categories if available
		if (categoryIds.length > 0) {
			postData.categories = [categoryIds[i % categoryIds.length]];
		}

		const image = await requestUtils.uploadMedia(
			getFixturePath(imageFiles[i % imageFiles.length])
		);
		const post = await requestUtils.rest({
			path: '/wp/v2/posts',
			method: 'POST',
			data: { ...postData, featured_media: image.id },
		});
		postIds.push(post.id);
	}

	return postIds;
}
