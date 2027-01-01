const GALLERY =
	'.wp-block-gallery, .gallery, .tiled-gallery__gallery, .vp-lightbox-gallery';
const GALLERY_LINK = [
	'.blocks-gallery-item > figure > a',
	'.wp-block-image > a',
	'.wp-block-image > figure > a',
	'.gallery-icon > a',
	'figure.tiled-gallery__item > a',
].join(', ');
const IMAGE_LINK = [
	GALLERY_LINK,
	'.wp-block-media-text > figure > a',
	'figure.wp-caption > a',
	'p > a',
	'a.vp-lightbox-gallery',
	'.vp-lightbox-gallery a',
].join(', ');

/**
 * Size of the linked file, as far as the thumbnail tells it. Without one the
 * lightbox fills the screen and shrinks the photo once a smaller file arrives.
 *
 * The lightbox keeps a size it is given, so there is none when the proportions
 * on the page may not be those of the file: a `<picture>` can show another crop,
 * a lazy loader a placeholder, and an SVG may have no size of its own.
 *
 * @param {HTMLAnchorElement} link  - link to the file.
 * @param {HTMLImageElement}  image - thumbnail inside the link.
 * @return {Object} `{ width, height }`, or an empty object.
 */
function getFileSize(link, image) {
	const { naturalWidth, naturalHeight, currentSrc } = image;

	if (
		!naturalWidth ||
		image.closest('picture') ||
		/\.svg$/i.test(link.pathname)
	) {
		return {};
	}

	const widths = new Map();
	const address = document.createElement('a');

	for (const [, url, width] of image.srcset.matchAll(
		/(\S+)\s+(\d+)w\s*(?:,|$)/g
	)) {
		address.href = url;
		widths.set(address.href, Number(width));
	}

	if (!image.srcset) {
		widths.set(image.src, naturalWidth);
	}

	const width = widths.has(currentSrc) && widths.get(link.href);

	return width
		? {
				width,
				height: Math.max(
					1,
					Math.round((width * naturalHeight) / naturalWidth)
				),
			}
		: {};
}

function parseImage(api, link) {
	const media = link.querySelector(':scope > img, :scope > picture');
	const image = media?.matches('img') ? media : media?.querySelector('img');
	if (
		!image ||
		!/\.(avif|bmp|gif|jfif|jpe?g|jpe|png|svg|tiff?|webp)$/i.test(
			link.pathname
		) ||
		!['http:', 'https:'].includes(link.protocol)
	) {
		return null;
	}

	const figure = link.parentElement.matches('.gallery-icon')
		? link.parentElement
		: link;
	const caption = figure.nextElementSibling;

	return {
		type: 'image',
		el: media,
		linkEl: link,
		src: api.encodeAddress(link.href),
		...getFileSize(link, image),
		caption: caption?.matches('figcaption')
			? `<div class="vp-portfolio__item-popup-description">${caption.innerHTML}</div>`
			: '',
	};
}

export function initWordPressImageLightbox(api) {
	document.addEventListener('click', (event) => {
		if (
			!api.vendor ||
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return;
		}

		const link = event.target.closest?.(IMAGE_LINK);
		const current = link && parseImage(api, link);
		if (!current) {
			return;
		}

		const gallery = link.closest(GALLERY);
		const links =
			gallery && gallery !== link
				? Array.from(
						gallery.querySelectorAll(
							gallery.matches('.vp-lightbox-gallery')
								? 'a'
								: GALLERY_LINK
						)
					).filter(
						(candidate) => candidate.closest(GALLERY) === gallery
					)
				: [link];
		const items = links
			.map((candidate) =>
				candidate === link ? current : parseImage(api, candidate)
			)
			.filter(Boolean);
		const index = items.indexOf(current);
		if (index < 0) {
			return;
		}

		const opened = api.open(items, index);
		if (opened === false) {
			return;
		}

		event.preventDefault();
		Promise.resolve(opened).then((result) => {
			if (result === false && link.isConnected) {
				window.location.assign(link.href);
			}
		});
	});
}
