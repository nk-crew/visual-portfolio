import apiFetch from '@wordpress/api-fetch';
import { Button } from '@wordpress/components';
import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

export default function useSavedLayoutUsage(id, isSaving = false) {
	const [result, setResult] = useState(null);
	const [request, setRequest] = useState(0);

	useEffect(() => {
		if (!id || isSaving) {
			return undefined;
		}

		let cancelled = false;

		apiFetch({ path: `/visual-portfolio/v1/saved-layouts/${id}/usage` })
			.then((usage) => {
				if (!cancelled) {
					setResult({ id, usage, request });
				}
			})
			.catch(() => {
				if (!cancelled) {
					setResult((previous) => ({
						id,
						usage: previous?.id === id ? previous.usage : undefined,
						request,
						failed: true,
					}));
				}
			});

		return () => {
			cancelled = true;
		};
	}, [id, isSaving, request]);

	if (!result || result.id !== id) {
		return { usage: null };
	}

	const { usage, failed } = result;
	const checking = request !== result.request;
	let message = '';
	if (checking) {
		message = __('Checking pages…', 'visual-portfolio');
	} else if (failed) {
		message = __(
			'Could not check where this layout is used.',
			'visual-portfolio'
		);
	} else if (!usage?.ready) {
		message = __(
			'Still counting pages. Some uses may be missing.',
			'visual-portfolio'
		);
	} else if (!usage.total) {
		message = __(
			'No pages found. Shortcodes stored in page builder settings may be missing.',
			'visual-portfolio'
		);
	} else if (request) {
		message = __('Page count updated.', 'visual-portfolio');
	}

	const notice = message && (
		<>
			<span role="status">{message}</span>
			{(request > 0 || failed || !usage?.ready) && (
				<>
					{' '}
					<Button
						variant="link"
						accessibleWhenDisabled
						disabled={isSaving || checking}
						onClick={() => setRequest((previous) => previous + 1)}
					>
						{__('Check again', 'visual-portfolio')}
					</Button>
				</>
			)}
		</>
	);

	return { usage, notice, isCurrent: !failed && !checking && usage?.ready };
}
