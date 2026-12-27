import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createZip } from '../../gutenberg/gallery-transfer/zip-writer.js';
import { getChecksum } from '../../gutenberg/loop-sources/gallery-import/checksum.js';
import { readZip } from '../../gutenberg/loop-sources/gallery-import/read-zip.js';

async function toEntry(name, content) {
	const blob = new Blob([content]);

	return { path: name, blob, checksum: await getChecksum(blob) };
}

test('an archive is read back with its names, order and bytes', async () => {
	const files = [
		await toEntry('config.json', '{"type":"x"}'),
		await toEntry(
			'images/001-Большое море.jpg',
			new Uint8Array([0, 255, 80, 75, 5, 6])
		),
		await toEntry('images/002-empty.gif', ''),
	];
	const entries = await readZip(createZip(files));

	assert.deepEqual(
		entries.map(({ path: name, size, checksum }) => [name, size, checksum]),
		files.map(({ path: name, blob, checksum }) => [
			name,
			blob.size,
			checksum,
		])
	);

	for (const [index, { blob }] of files.entries()) {
		assert.deepEqual(
			await (await entries[index].getFile()).arrayBuffer(),
			await blob.arrayBuffer()
		);
	}
});

test('a file over 4 GB keeps its size, and the file after it is found', async () => {
	const folder = await mkdtemp(path.join(tmpdir(), 'vp-zip-'));

	try {
		const big = path.join(folder, 'big.mp4');
		const handle = await open(big, 'w');

		// The file has a length and no data, so it takes no space.
		await handle.truncate(2 ** 32 + 5);
		await handle.close();

		const entries = await readZip(
			createZip([
				{
					path: 'big.mp4',
					blob: await openAsBlob(big),
					checksum: '00000001',
				},
				await toEntry('after.txt', 'after'),
			])
		);

		assert.deepEqual(
			entries.map(({ size }) => size),
			[2 ** 32 + 5, 5]
		);
		assert.equal(await (await entries[1].getFile()).text(), 'after');
	} finally {
		await rm(folder, { recursive: true });
	}
});
