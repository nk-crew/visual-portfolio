const IMAGE =
	'img.vp-loop-image:not(.vp-lazyload, .vp-lazyloading, .vp-lazyloaded)';
const LAZY_LOADING_CLASS = 'vp-lazyloading';
const LAZY_LOADING = `img.${LAZY_LOADING_CLASS}`;
const canAnimate = window.matchMedia('(prefers-reduced-motion: no-preference)');

// The images the lazy loader is loading now.
const lazyLoading = new WeakSet(window.document.querySelectorAll(LAZY_LOADING));

window.document.addEventListener('lazybeforeunveil', ({ target }) => {
	lazyLoading.add(target);
});
window.document.addEventListener('lazyloaded', ({ target }) => {
	lazyLoading.delete(target);
});

/**
 * Hand an image nobody is loading back to the lazy loader.
 *
 * The router remembers the first page as it finds it, with the class of an
 * image that was loading at that moment. Rendered again, the image has the
 * class and no one to take it off, and would stay hidden.
 *
 * @param {HTMLElement} image Image.
 */
function resumeLazyLoading(image) {
	if (image.matches(LAZY_LOADING) && !lazyLoading.has(image)) {
		image.classList.replace(LAZY_LOADING_CLASS, 'vp-lazyload');
	}
}

export function watchImages(list) {
	const watch = (image) => {
		resumeLazyLoading(image);

		if (image.matches(IMAGE) && !image.complete) {
			image.classList.add('vp-loop-image-pending');
		}
	};

	const settle = ({ target: image, type }) => {
		if (!image.matches('img.vp-loop-image-pending')) {
			return;
		}

		image.classList.remove('vp-loop-image-pending');
		if (
			'load' === type &&
			canAnimate.matches &&
			!image.matches('[fetchpriority="high"], [data-skip-lazy]')
		) {
			image.animate([{ opacity: 0.2, offset: 0 }], {
				duration: 180,
				easing: 'ease-out',
			});
		}
	};

	list.addEventListener('load', settle, true);
	list.addEventListener('error', settle, true);
	list.querySelectorAll('img').forEach(watch);

	const observer = new window.MutationObserver((mutations) => {
		mutations.forEach(({ target, addedNodes, attributeName }) => {
			if ('class' === attributeName) {
				resumeLazyLoading(target);
			} else if (attributeName) {
				watch(target);
			}

			addedNodes.forEach((node) => {
				if (node.nodeType === window.Node.ELEMENT_NODE) {
					watch(node);
					node.querySelectorAll('img').forEach(watch);
				}
			});
		});
	});

	observer.observe(list, {
		attributeFilter: ['class', 'src', 'srcset'],
		childList: true,
		subtree: true,
	});

	return () => {
		observer.disconnect();
		list.removeEventListener('load', settle, true);
		list.removeEventListener('error', settle, true);
	};
}
