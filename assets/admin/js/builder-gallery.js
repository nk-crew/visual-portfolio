import apiFetch from '@wordpress/api-fetch';
import { __ } from '@wordpress/i18n';
import $ from 'jquery';

const { create, library } = window.VPBuilderGallery;

function galleryChoice(layout) {
	const $cover = $('<span class="vpf-builder-cover" aria-hidden="true">');
	if (layout.thumbnail) {
		$('<img>', {
			alt: '',
			loading: 'lazy',
			referrerpolicy: layout.thumbnail_from_url
				? 'no-referrer'
				: undefined,
		})
			.on('error', (event) => event.target.remove())
			.attr('src', layout.thumbnail)
			.appendTo($cover);
	}

	return $('<span class="vpf-builder-choice">').append(
		$cover,
		$('<span>')
			.text(layout.title)
			.append($('<small>').text(`#${layout.id}`))
	);
}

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

function refreshPreview(id, elementorModel) {
	if (elementorModel) {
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

function mount($field, value, elementorModel) {
	const $select = $field.find('select').first();
	if (!$select.length || $field.find('.vpf-builder-gallery').length) {
		return;
	}

	if (!elementorModel) {
		$select
			.data('select2')
			?.dropdown.$dropdown.addClass('vpf-builder-dropdown');
	}

	const prefix = elementorModel ? 'post-id-' : '';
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
			request?.abort();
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

	let layouts = new Map();
	let request;
	let edited;

	function render() {
		const id = Number($select.val()?.replace(prefix, ''));
		const current = layouts.get($select.val());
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
				path: '/visual-portfolio/v1/get_layouts/?thumbnails=1',
				signal,
				cache: 'no-store',
			});
		} catch {
			if (!signal.aborted) {
				$error.prop('hidden', false);
			}
			return;
		}
		// Select2 keeps references to the original options while the menu is open.
		if ($select.data('select2')?.isOpen()) {
			await new Promise((resolve) =>
				$select.one('select2:close', resolve)
			);
		}
		if (signal.aborted || !$select[0].isConnected) {
			return;
		}

		$error.prop('hidden', true);
		const selected = $select.val() || '';
		const previous = layouts.get(selected);
		layouts = new Map(
			result.response.map((item) => [prefix + item.id, item])
		);
		const options = result.response.map(
			({ id, title }) =>
				new Option(title ? `${title} · #${id}` : `#${id}`, prefix + id)
		);
		const current = layouts.get(selected);
		if (selected && !current) {
			options.push(unavailableOption(selected));
		}

		const select2 = $select.data('select2');
		const template = ({ id, text }) =>
			layouts.has(id) ? galleryChoice(layouts.get(id)) : text;
		select2?.options.set('templateResult', template);
		select2?.options.set('templateSelection', template);
		select2?.dropdown.$search?.attr(
			'placeholder',
			__('Search by title or ID', 'visual-portfolio')
		);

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

		if (
			current &&
			(edited === current.id ||
				(previous && previous.modified !== current.modified))
		) {
			refreshPreview(current.id, elementorModel);
		}
		edited = null;
	}

	function unavailableOption(selected) {
		const option = new Option(
			`#${selected.replace(prefix, '')}`,
			selected,
			false,
			true
		);
		option.className = 'vpf-unavailable';
		return option;
	}

	function restoreOption(saved) {
		if (saved && !$select.val()) {
			const id = String(saved).replace(prefix, '');
			$select
				.append(unavailableOption(prefix + id))
				.trigger('change.select2');
		}
	}

	restoreOption(value);
	$select.on('change', () => {
		// Undo can restore a missing ID. Clearing selects the blank option instead.
		if (elementorModel && $select[0].selectedIndex === -1) {
			restoreOption(elementorModel.get('settings').get('saved_id'));
		}
		$select.find('.vpf-unavailable:not(:selected)').remove();
		render();
	});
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
					editor.model
				);
			}
		}
	);
});

$(document).on('vcPanel.shown', '#vc_ui-panel-edit-element', function () {
	const model = window.vc.edit_element_block_view.model;
	if (model.get('shortcode') === 'visual_portfolio') {
		mount(
			$(this).find('[data-vc-shortcode-param-name="id"]'),
			model.get('params').id
		);
	}
});
