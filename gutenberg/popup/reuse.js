import { createLightbox } from '@reuse-sh/lightbox';
import { embed } from '@reuse-sh/lightbox/embed';
import { html } from '@reuse-sh/lightbox/html';
import { iframe } from '@reuse-sh/lightbox/iframe';
import { video } from '@reuse-sh/lightbox/video';
import '@reuse-sh/lightbox/unlayered/base.css';
import '@reuse-sh/lightbox/unlayered/theme.css';
import '@reuse-sh/lightbox/unlayered/themes/dark.css';
import './reuse.scss';

const { __, settingsPopupGallery: settings } = window.VPData;
let active;

const LOOP_SELECTOR = '.vp-block-loop';
const ITEM_SELECTOR = '.wp-block-visual-portfolio-item-template__item';
const CAROUSEL_SELECTOR = '[data-vp-carousel-src]';

function getItemLink(item, isLoop) {
	return (
		item?.linkEl ||
		(!isLoop && item?.el?.querySelector('.vp-portfolio__item-img > a'))
	);
}

function isVisibleFocusTarget(link) {
	if (
		!link?.isConnected ||
		link.checkVisibility?.({ visibilityProperty: true }) === false
	) {
		return false;
	}

	const frame = link.closest(CAROUSEL_SELECTOR)?.getBoundingClientRect();
	const rect = link.getBoundingClientRect();
	return (
		rect.width > 0 &&
		rect.height > 0 &&
		Math.min(
			rect.right,
			frame?.right ?? window.innerWidth,
			window.innerWidth
		) > Math.max(rect.left, frame?.left ?? 0, 0) &&
		Math.min(
			rect.bottom,
			frame?.bottom ?? window.innerHeight,
			window.innerHeight
		) > Math.max(rect.top, frame?.top ?? 0, 0)
	);
}

function revealCarouselLink(link, carousel) {
	const slide = link?.closest(ITEM_SELECTOR);
	if (
		!link?.isConnected ||
		slide?.parentElement !== carousel ||
		link.closest(CAROUSEL_SELECTOR) !== carousel ||
		link.checkVisibility?.() === false ||
		isVisibleFocusTarget(link)
	) {
		return;
	}

	const index = Array.from(carousel.children)
		.filter((item) => item.matches(ITEM_SELECTOR))
		.indexOf(slide);
	carousel.dispatchEvent(
		new window.CustomEvent('vp-carousel-go-to', {
			detail: { index, behavior: 'instant' },
		})
	);
}

function getFocusTarget(link, opener) {
	if (isVisibleFocusTarget(link)) {
		return link;
	}

	const carousel = opener?.closest(CAROUSEL_SELECTOR);
	if (carousel) {
		revealCarouselLink(opener, carousel);
	}
	return opener;
}

function toSlide(item, isLoop, opener) {
	const image = item.el?.matches('img')
		? item.el
		: item.el?.querySelector('img');
	const link = getItemLink(item, isLoop);
	const template = window.VPPopupAPI.parseItem(item.el);
	const caption = document.createElement('template');
	// The first template of an album holds the caption of its first photo only.
	caption.innerHTML =
		item.caption ||
		(item.isAlbumImage
			? ''
			: (template?.$title?.outerHTML || '') +
				(template?.$description?.outerHTML || ''));
	const poster = item.poster || template?.data?.vpPopupPoster;
	// Reuse prefers an image inside the origin link over previewSrc. An album
	// shares that link even when its cover is not the photo being opened.
	const cover = image?.currentSrc;
	const useCover =
		!item.isAlbumImage ||
		(cover &&
			([item.src, item.srcMedium, item.srcSmall].includes(cover) ||
				(item.srcset || '').split(/\s+/).includes(cover)));
	const previewSrc = useCover ? poster || cover : undefined;
	const slide = {
		width: item.width,
		height: item.height,
		alt: image?.alt,
		caption: caption.content.textContent.trim(),
		captionMarkup: caption.content,
		origin: () => {
			if (!useCover) {
				return null;
			}
			return item.type === 'image' && image?.naturalWidth
				? image
				: link || null;
		},
		focusTarget: () => getFocusTarget(link, opener),
		previewSrc: previewSrc || item.srcSmall,
		thumbnailSrc:
			item.srcSmall ||
			(!isLoop && (previewSrc || (item.type === 'image' && item.src))) ||
			undefined,
		raw: item,
	};

	if (item.type === 'embed' && item.embed && !item.src) {
		return {
			...slide,
			type: 'html',
			html() {
				const content = document.createElement('template');
				content.innerHTML = item.embed;
				return content.content;
			},
		};
	}

	if (item.type === 'embed' && item.src) {
		let url;
		try {
			url = new URL(item.src, document.baseURI);
		} catch {
			return null;
		}
		if (!['http:', 'https:'].includes(url.protocol)) {
			return null;
		}

		return {
			...slide,
			type: /\.(mp4|webm|ogv|ogg|mov|m4v)$/i.test(url.pathname)
				? 'video'
				: /^(www\.(youtube|youtube-nocookie)\.com|player\.vimeo\.com)$/.test(
							url.hostname
						)
					? 'embed'
					: 'iframe',
			src: url.href,
		};
	}

	const src = item.src;
	if (!src || item.type !== 'image') {
		return null;
	}

	const srcset =
		item.srcset ||
		[
			[item.srcSmall, item.srcSmallWidth],
			[item.srcMedium, item.srcMediumWidth],
			[src, item.width],
		]
			.filter(([url, width]) => url && width > 0)
			.filter(
				([url], index, candidates) =>
					candidates.findIndex(([candidate]) => candidate === url) ===
					index
			)
			.map(([url, width]) => `${url} ${width}w`)
			.join(', ');

	return { ...slide, src, srcset };
}

function captionSlot({ document: doc }) {
	const node = doc.createElement('div');
	node.className = 're-lightbox-caption vp-loop-lightbox-caption';
	node.hidden = true;
	node.tabIndex = 0;
	node.addEventListener('keydown', (event) => {
		if (
			['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) &&
			node.scrollHeight > node.clientHeight
		) {
			event.stopPropagation();
		}
	});
	let previous;

	return {
		node,
		update({ item }) {
			if (item !== previous) {
				previous = item;
				node.replaceChildren(
					item?.captionMarkup?.cloneNode(true) ?? item?.caption ?? ''
				);
				node.hidden = !item?.caption;
			}
		},
	};
}

function shareSlot({ document: doc, lightbox }, shareUrl) {
	const node = doc.createElement('div');
	node.className = 'vp-loop-lightbox-share';
	const button = doc.createElement('button');
	button.type = 'button';
	button.className = 're-lightbox-button';
	button.title = __.pswp_share;
	button.setAttribute('aria-label', __.pswp_share);
	button.setAttribute('aria-expanded', 'false');
	button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M7 11H6a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2h-1"/></svg>`;
	const links = doc.createElement('div');
	links.className = 'vp-loop-lightbox-share-links';
	links.id = 'vp-loop-lightbox-share-links';
	links.hidden = true;
	button.setAttribute('aria-controls', links.id);
	const services = [
		[__.loop_share_fb, 'https://www.facebook.com/sharer/sharer.php', 'u'],
		[__.pswp_share_x, 'https://x.com/intent/tweet', 'url'],
		[
			__.pswp_share_li,
			'https://www.linkedin.com/sharing/share-offsite/',
			'url',
		],
		[
			__.loop_share_pin,
			'https://www.pinterest.com/pin/create/button/',
			'url',
		],
	].map(([label, href, key]) => {
		const link = doc.createElement('a');
		link.textContent = label;
		link.target = '_blank';
		link.rel = 'noopener noreferrer';
		links.append(link);
		return { link, href, key };
	});
	node.append(button, links);

	const setOpen = (open) => {
		links.hidden = !open;
		button.setAttribute('aria-expanded', String(open));
	};
	const dismiss = () => {
		setOpen(false);
		button.focus({ preventScroll: true });
	};
	const onEscape = (event) => {
		if (event.key === 'Escape' && !links.hidden) {
			event.preventDefault();
			dismiss();
		}
	};
	const dialog = lightbox.getSlide(0)?.closest('dialog');
	dialog?.addEventListener('keydown', onEscape, true);
	button.addEventListener('click', () => setOpen(links.hidden));
	node.addEventListener('pointerdown', (event) => {
		if (event.target === node) {
			event.preventDefault();
		}
	});
	node.addEventListener('click', (event) => {
		if (event.target === node) {
			dismiss();
		}
	});
	node.addEventListener('focusout', ({ relatedTarget }) => {
		if (!links.hidden && relatedTarget && !node.contains(relatedTarget)) {
			setOpen(false);
		}
	});

	return {
		node,
		update(state) {
			if (!links.hidden && state.isClosing) {
				setOpen(false);
			}

			const { item } = state;
			const destination =
				(typeof shareUrl === 'function' && shareUrl(state)) ||
				(!item?.type && item?.src) ||
				doc.location.href;

			for (const { link, href, key } of services) {
				const url = new URL(href);
				url.searchParams.set(key, destination);
				if (url.hostname === 'www.pinterest.com' && item?.src) {
					url.searchParams.set(
						'media',
						new URL(item.src, doc.baseURI).href
					);
				}
				link.href = url.href;
			}
		},
		destroy() {
			dialog?.removeEventListener('keydown', onEscape, true);
		},
	};
}

function toolbarSlot(context, shareUrl) {
	const { document: doc, lightbox } = context;
	const node = doc.createDocumentFragment();
	const share = settings.show_share_button
		? shareSlot(context, shareUrl)
		: null;
	let button;

	if (settings.show_thumbs) {
		button = doc.createElement('button');
		button.type = 'button';
		button.className = 're-lightbox-button vp-loop-lightbox-thumbnails';
		button.setAttribute('aria-label', __.fancybox_thumbs);
		node.append(button);
	}

	if (share) {
		node.append(share.node);
	}

	const hasThumbnails = () =>
		!!button?.closest('.re-lightbox')?.hasAttribute('data-thumbnails');
	const sync = () => {
		button?.setAttribute('aria-expanded', String(hasThumbnails()));
	};
	const toggle = () => {
		lightbox.setOptions({ thumbnailsVisible: !hasThumbnails() });
		sync();
	};
	button?.addEventListener('click', toggle);

	return {
		node,
		update(state) {
			sync();
			share?.update(state);
		},
		destroy() {
			button?.removeEventListener('click', toggle);
			share?.destroy();
		},
	};
}

export function openReuse(items, index, gallery) {
	const api = window.VPPopupAPI;
	const root = gallery?.$item[0];
	const isLoop = root?.matches(LOOP_SELECTOR);
	const selected = items[index];
	const opener = getItemLink(selected, isLoop);
	const list = isLoop ? selected?.el?.closest(CAROUSEL_SELECTOR) : null;
	const carousel = list?.closest(LOOP_SELECTOR) === root ? list : null;
	const slides = items
		.map((item) => toSlide(item, isLoop, opener))
		.filter(Boolean);
	const start = slides.findIndex(({ raw }) => raw === selected);

	if (start < 0) {
		return false;
	}

	const controls = {
		arrows: !!settings.show_arrows,
		counter: !!settings.show_counter,
		zoom: !!settings.show_zoom_button,
		fullscreen: !!settings.show_fullscreen_button,
		download: !!settings.show_download_button,
		close: !!settings.show_close_button,
		slideshow: !!settings.show_slideshow,
	};
	const options = {
		className: 'vp-loop-lightbox',
		content: [embed(), iframe(), video(), html()],
		controls,
		imageClick: settings.click_to_zoom ? 'zoom' : 'none',
		thumbnails: settings.show_thumbs
			? !isLoop &&
				window.VPData.pro &&
				settings.thumbs_position === 'vertical'
				? 'side'
				: 'bottom'
			: false,
		thumbnailsVisible: !!(isLoop
			? settings.thumbs_auto_start
			: settings.classic_thumbs_auto_start),
		loop: !!isLoop || settings.loop !== false,
		history: false,
		slots: {
			footer: captionSlot,
			...(settings.show_share_button || settings.show_thumbs
				? {
						toolbarEnd: (context) =>
							toolbarSlot(context, options.shareUrl),
					}
				: {}),
		},
		strings: {
			close: __.pswp_close,
			previous: __.pswp_prev,
			next: __.pswp_next,
			zoomIn: __.pswp_zoom,
			zoomOut: __.pswp_zoom,
			fullscreenEnter: __.pswp_fs,
			fullscreenExit: __.pswp_fs,
			download: __.pswp_download,
			thumbnails: __.fancybox_thumbs,
			slideshowStart: __.fancybox_play_start,
			slideshowStop: __.fancybox_play_stop,
		},
	};

	function emit(event, args) {
		api.emitEvent(event, args, gallery);
		if (!isLoop) {
			const name = event.replace(
				/[A-Z]/g,
				(letter) => `-${letter.toLowerCase()}`
			);
			(root || document).dispatchEvent(
				new window.CustomEvent(`vp-${name}`, {
					bubbles: true,
					detail: [gallery ?? null, ...args],
				})
			);
		}
	}

	emit('beforeInitPopup', [options, slides, start]);
	active?.destroy();
	if (api.instance) {
		api.close();
	}

	const viewerOptions = { ...options };
	delete viewerOptions.shareUrl;
	// The WordPress router disables styles absent from the next page's HTML.
	// Webpack loads this sheet with the viewer and reuses it on later opens.
	const styles = document.querySelector(
		'link[rel="stylesheet"][href*="/gutenberg/popup/lightbox.css"]'
	);
	if (styles?.sheet?.disabled) {
		styles.sheet.disabled = false;
	}
	const lightbox = createLightbox(viewerOptions);
	const stopsSlideshowAtEnd =
		isLoop && window.VPData.pro
			? settings.loop === false
			: options.loop === false;
	if (stopsSlideshowAtEnd) {
		lightbox.subscribe((state) => {
			if (state.isPlaying && !state.canNext) lightbox.pause();
		});
	}
	const rawItems = slides.map(({ raw }) => raw);
	const { close, append } = api;
	const closeReuse = () => lightbox.close();
	const appendReuse = (more = []) => {
		const added = more
			.map((item) => toSlide(item, isLoop, opener))
			.filter(Boolean);
		lightbox.append(added);
		rawItems.push(...added.map(({ raw }) => raw));
	};
	const clear = () => {
		if (active === lightbox) {
			active = undefined;
		}
		if (api.close === closeReuse) {
			api.close = close;
		}
		if (api.append === appendReuse) {
			api.append = append;
		}
		if (api.instance === lightbox) {
			api.instance = false;
			api.rawItems = false;
			api.portfolio = false;
		}
	};

	const setCarouselPlaying = (playing) => {
		carousel?.dispatchEvent(
			new window.CustomEvent('vp-carousel-autoplay', {
				detail: { playing },
			})
		);
	};

	lightbox.on('open', ({ slide }) => {
		const dialog = slide.closest('.re-lightbox');

		setCarouselPlaying(false);
		if (CSS.supports('background-color', settings.background_color)) {
			dialog.style.setProperty(
				'--re-lightbox-background',
				settings.background_color
			);
		}

		// Reuse focuses the close button, which only a keyboard needs: opened
		// with a pointer, the button would wear the theme's focus color. The
		// photo keeps the focus inside the dialog, and Tab leads to the controls.
		// From a player Tab would lead into its frame, which keeps Escape.
		if (
			!lightbox.getState().item.type &&
			dialog.querySelector(
				'.re-lightbox-close:focus:is(:not(:focus-visible), [data-re-focus-quiet])'
			)
		) {
			const viewport = dialog.querySelector('.re-lightbox-viewport');

			// Reuse's mark for a focus without a ring: Safari would frame the
			// whole photo at the first arrow key.
			viewport.toggleAttribute('data-re-focus-quiet', true);
			viewport.addEventListener(
				'blur',
				() => viewport.removeAttribute('data-re-focus-quiet'),
				{ once: true }
			);
			viewport.focus({ preventScroll: true, focusVisible: false });
		}
	});
	lightbox.on('beforechange', (event) =>
		emit('beforeChangePopup', [lightbox, event])
	);
	lightbox.on('change', (event) => {
		if (lightbox.getState().item.type) {
			document
				.querySelector(
					'.re-lightbox:has(.re-lightbox-viewport[data-re-focus-quiet]:focus) .re-lightbox-close'
				)
				?.focus({ preventScroll: true });
		}

		emit('afterChangePopup', [lightbox, event]);
	});
	lightbox.on('beforeclose', (event) => {
		emit('beforeClosePopup', [lightbox, event]);
		if (event.defaultPrevented || !carousel) {
			return;
		}

		const current = lightbox.getState().item?.raw;
		revealCarouselLink(getItemLink(current, isLoop), carousel);
	});
	lightbox.on('closed', (event) => {
		setCarouselPlaying(true);
		clear();
		emit('destroyPopup', [lightbox, event]);
	});

	active = lightbox;
	Object.assign(api, {
		instance: lightbox,
		rawItems,
		portfolio: gallery,
		close: closeReuse,
		append: appendReuse,
	});

	try {
		lightbox.open(slides, start);
	} catch {
		clear();
		lightbox.destroy();
		return false;
	}

	emit('initPopup', [options, slides, start, lightbox]);
	return true;
}
