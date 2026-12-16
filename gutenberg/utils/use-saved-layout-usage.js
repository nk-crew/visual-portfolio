import apiFetch from '@wordpress/api-fetch';
import { Button } from '@wordpress/components';
import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

export default function useSavedLayoutUsage(id, isSaving = false) {
	const [usage, setUsage] = useState(null);
	const [request, setRequest] = useState(0);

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
	}, [id, isSaving, request]);

	let notice = null;
	if (usage !== null && !usage.ready) {
		notice = (
			<>
				{usage
					? __(
							'Still counting pages. Some uses may be missing.',
							'visual-portfolio'
						)
					: __(
							'Could not check where this layout is used.',
							'visual-portfolio'
						)}{' '}
				<Button
					variant="link"
					disabled={isSaving}
					onClick={() => {
						setUsage(null);
						setRequest((previous) => previous + 1);
					}}
				>
					{__('Check again', 'visual-portfolio')}
				</Button>
			</>
		);
	} else if (usage?.total === 0) {
		notice = __(
			'No pages found. Shortcodes stored in page builder settings may be missing.',
			'visual-portfolio'
		);
	}

	return { usage, notice };
}
