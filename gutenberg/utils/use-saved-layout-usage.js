import apiFetch from '@wordpress/api-fetch';
import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

export default function useSavedLayoutUsage(id, isSaving = false) {
	const [usage, setUsage] = useState(null);

	useEffect(() => {
		if (!id || isSaving) {
			return undefined;
		}

		let cancelled = false;

		apiFetch({ path: `/visual-portfolio/v1/saved-layouts/${id}/usage` })
			.then((result) => !cancelled && setUsage(result))
			.catch(() => !cancelled && setUsage(false));

		return () => {
			cancelled = true;
		};
	}, [id, isSaving]);

	let notice = '';
	if (usage === false) {
		notice = __(
			'Could not check where this layout is used.',
			'visual-portfolio'
		);
	} else if (usage && !usage.ready) {
		notice = __(
			'Still counting pages. Some uses may be missing.',
			'visual-portfolio'
		);
	}

	return { usage, notice };
}
