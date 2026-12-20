import { getFixturePath } from '../utils/fixture-path';
import { expect, test } from '../utils/media-test';

test('copies survive edits and deletion of the first upload', async ({
	requestUtils,
}) => {
	const upload = () =>
		requestUtils.uploadMedia(getFixturePath('image-800x600.png'));
	const [first, second] = await Promise.all([upload(), upload()]);
	try {
		expect(second.id).not.toBe(first.id);
		expect(second.source_url).not.toBe(first.source_url);
		await requestUtils.rest({
			method: 'POST',
			path: `/wp/v2/media/${first.id}`,
			data: { alt_text: 'Changed' },
		});
		await requestUtils.deleteMedia(first.id);
		const third = await upload();
		try {
			expect(third.alt_text).toBe('');
			expect(third.id).not.toBe(second.id);
			expect(Object.keys(third.media_details.sizes).sort()).toEqual(
				Object.keys(first.media_details.sizes).sort()
			);
			for (const image of [second, third]) {
				const thumbnail =
					image.media_details.sizes.thumbnail.source_url;
				const response = await requestUtils.request.get(thumbnail);
				expect(response.ok()).toBe(true);
				await response.dispose();
			}
		} finally {
			await requestUtils.deleteMedia(third.id);
		}
	} finally {
		await requestUtils.deleteMedia(second.id);
	}
});
