const IMAGE =
	'img.vp-loop-image:not(.vp-lazyload, .vp-lazyloading, .vp-lazyloaded)';
const canAnimate = window.matchMedia('(prefers-reduced-motion: no-preference)');

export function watchImages(list) {
	const watch = (image) => {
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
	list.querySelectorAll(IMAGE).forEach(watch);

	const observer = new window.MutationObserver((mutations) => {
		mutations.forEach(({ target, addedNodes, type }) => {
			if ('attributes' === type) {
				watch(target);
			}

			addedNodes.forEach((node) => {
				if (node.nodeType === window.Node.ELEMENT_NODE) {
					watch(node);
					node.querySelectorAll(IMAGE).forEach(watch);
				}
			});
		});
	});

	observer.observe(list, {
		attributeFilter: ['src', 'srcset'],
		childList: true,
		subtree: true,
	});

	return () => {
		observer.disconnect();
		list.removeEventListener('load', settle, true);
		list.removeEventListener('error', settle, true);
	};
}
