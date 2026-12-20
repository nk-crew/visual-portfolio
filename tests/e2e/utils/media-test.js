import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { test as base } from '@wordpress/e2e-test-utils-playwright';

export {
	Admin,
	Editor,
	expect,
	PageUtils,
} from '@wordpress/e2e-test-utils-playwright';

// The site owns the pristine files across workers and retries. Serialise
// simultaneous requests for the same image so only one builds the sizes.
export const test = base.extend({
	requestUtils: async ({ requestUtils }, use) => {
		const upload = requestUtils.uploadMedia;
		const pending = new Map();
		requestUtils.uploadMedia = (file) => {
			const name = typeof file === 'string' ? basename(file) : file.name;
			if (!/\.(?:png|jpe?g|webp|gif)$/i.test(name)) {
				return upload(file);
			}
			const hash = createHash('sha256')
				.update(
					typeof file === 'string' ? readFileSync(file) : file.buffer
				)
				.digest('hex');
			const fixture = (id) =>
				requestUtils.rest({
					path: `/vpf-test/v1/image/${hash}`,
					method: 'POST',
					data: { name, id },
				});
			const next = (pending.get(hash) || Promise.resolve()).then(
				async () => {
					const copy = await fixture();
					if (copy) return copy;
					const image = await upload(file);
					await fixture(image.id);
					return image;
				}
			);
			pending.set(hash, next);
			return next.finally(() => {
				if (pending.get(hash) === next) pending.delete(hash);
			});
		};
		try {
			await use(requestUtils);
		} finally {
			requestUtils.uploadMedia = upload;
		}
	},
});
