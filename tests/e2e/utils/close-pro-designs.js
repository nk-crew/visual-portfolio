/**
 * Close the window of designs Pro opens over the layout step, once a gallery
 * has its content, whenever it is in the way of a test.
 *
 * @param {Object} page - Playwright page.
 * @return {Promise<void>} resolves once the handler is set.
 */
export async function closeProDesigns(page) {
	await page.addLocatorHandler(
		page.getByRole('dialog', { name: 'Choose a gallery design' }),
		() => page.keyboard.press('Escape')
	);
}
