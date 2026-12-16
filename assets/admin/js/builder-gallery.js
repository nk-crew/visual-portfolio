import apiFetch from '@wordpress/api-fetch';
import { __ } from '@wordpress/i18n';
import $ from 'jquery';

const { create, library } = window.VPBuilderGallery;

function link(url, label) {
	if (!url) {
		return null;
	}

	return $('<a>', { href: url, target: '_blank', rel: 'noopener noreferrer' })
		.text(label)
		.append(
			'<span class="dashicons dashicons-external" aria-hidden="true"></span>'
		);
}

function refreshPreview(id, elementor) {
	if (elementor) {
		window.elementor.$previewContents
			.find(`.visual-portfolio-elementor-preview[data-id="${id}"] iframe`)
			.each((_, frame) => frame.setAttribute('src', frame.src));
		return;
	}

	const { vc } = window;
	const model = vc.edit_element_block_view.model;
	if (vc.$frame && Number(model.get('params').id) === id) {
		// WPBakery marks the page dirty even when only refreshing its preview.
		const changed = vc.data_changed;
		vc.builder.update(model);
		if (!changed) {
			vc.unsetDataChanged();
		}
	}
}

function mount($field, value, elementor) {
	const $select = $field.find('select').first();
	if (!$select.length || $field.find('.vpf-builder-gallery').length) {
		return;
	}

	const prefix = elementor ? 'post-id-' : '';
	const $controls = $field.children();
	const $details = $(
		'<div class="vpf-builder-gallery" aria-live="polite">'
	).appendTo($field);
	const $heading = $('<strong>')
		.text(
			create
				? __('Create your first gallery', 'visual-portfolio')
				: __('No published galleries yet', 'visual-portfolio')
		)
		.prepend(
			'<span class="dashicons dashicons-format-gallery" aria-hidden="true"></span>'
		);
	const $hint = $('<p>');
	const $links = $('<div class="vpf-builder-gallery-links">');
	const $edit = link('#', __('Edit Gallery', 'visual-portfolio')).on(
		'click',
		() => {
			edited = Number($select.val().replace(prefix, ''));
		}
	);
	const $create = link(create, __('Create Gallery', 'visual-portfolio'));
	const $library = link(library, __('Saved Layouts', 'visual-portfolio'));
	const $warning = $('<p>').text(
		__('Edits apply everywhere this gallery is used.', 'visual-portfolio')
	);
	const $error = $('<p hidden>').text(
		__(
			'Could not refresh galleries. Switch back to this tab to retry.',
			'visual-portfolio'
		)
	);
	$links.append($create, $library);
	$details.append($heading, $hint, $links, $warning, $error);

	let layouts = [];
	let request;
	let edited;

	function render() {
		const id = Number($select.val()?.replace(prefix, ''));
		const current = layouts.find((item) => item.id === id);
		const empty = !id && $select[0].options.length <= 1;
		$controls.toggle(
			!empty ||
				!!$field.find(
					'.elementor-control-dynamic-switcher, .elementor-dynamic-cover'
				).length
		);
		$heading.toggle(empty);
		$create?.toggleClass('is-primary', empty);
		$library?.toggle(!id);
		$hint.toggle(!id);
		if (empty) {
			$hint.text(
				create
					? __(
							'Add images and publish a Saved Layout in a new tab. Then return here to select it.',
							'visual-portfolio'
						)
					: __(
							'Ask a site editor to publish a Saved Layout.',
							'visual-portfolio'
						)
			);
		} else if (!id) {
			$hint.text(
				create
					? __(
							'Choose a published gallery or create a new one.',
							'visual-portfolio'
						)
					: __('Choose a published gallery.', 'visual-portfolio')
			);
		}

		if (current?.edit_url) {
			$edit.attr('href', current.edit_url).prependTo($links);
		} else {
			$edit.detach();
		}
		$warning.toggle(!!current?.edit_url);
	}

	async function refresh() {
		request?.abort();
		request = new AbortController();
		const { signal } = request;
		let result;
		try {
			result = await apiFetch({
				path: '/visual-portfolio/v1/get_layouts/',
				signal,
				cache: 'no-store',
			});
		} catch {
			if (!signal.aborted) {
				$error.prop('hidden', false);
			}
			return;
		}
		if (signal.aborted || !$select[0].isConnected) {
			return;
		}

		$error.prop('hidden', true);
		const selected = $select.val() || '';
		const previous = layouts.find((item) => prefix + item.id === selected);
		layouts = result.response;
		const options = layouts.map(
			({ id, title }) =>
				new Option(title ? `${title} · #${id}` : `#${id}`, prefix + id)
		);
		if (selected && !options.some((option) => option.value === selected)) {
			options.push(
				new Option(`#${selected.replace(prefix, '')}`, selected)
			);
		}

		// Only notify Select2. A plain change marks the page as edited.
		$select
			.empty()
			.append(
				new Option(__('Select a gallery…', 'visual-portfolio'), ''),
				options
			)
			.val(selected)
			.trigger('change.select2');
		render();

		const current = layouts.find((item) => prefix + item.id === selected);
		if (
			current &&
			(edited === current.id ||
				(previous && previous.modified !== current.modified))
		) {
			refreshPreview(current.id, elementor);
		}
		edited = null;
	}

	// Builders can reopen a cached form after a layout was created or removed.
	if (value && !$select.val()) {
		const id = String(value).replace(prefix, '');
		$select
			.append(new Option(`#${id}`, prefix + id, true, true))
			.trigger('change.select2');
	}
	$select.on('change', render);
	$(window)
		.off('focus.vpfGallery')
		.on('focus.vpfGallery', () => {
			if ($select[0].isConnected) {
				refresh();
			} else {
				$(window).off('focus.vpfGallery');
			}
		});
	render();
	refresh();
}

$(window).on('elementor:init', () => {
	window.elementor.channels.editor.on(
		'section:activated',
		(section, editor) => {
			if (
				editor.model?.get('widgetType') === 'visual-portfolio' &&
				section === 'content_section'
			) {
				mount(
					editor.$el.find('.elementor-control-saved_id'),
					editor.model.get('settings').get('saved_id'),
					true
				);
			}
		}
	);
});

$(() => {
	window.vc?.events?.on('editElementPanel:ready', () => {
		const panel = window.vc.edit_element_block_view;
		if (panel.model.get('shortcode') === 'visual_portfolio') {
			mount(
				panel.$el.find('[data-vc-shortcode-param-name="id"]'),
				panel.model.get('params').id,
				false
			);
		}
	});
});
