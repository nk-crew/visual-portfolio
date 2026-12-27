import { speak } from '@wordpress/a11y';
import { Button, CheckboxControl, SearchControl } from '@wordpress/components';
import { useMemo, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import {
	compareCategories,
	countCategories,
	getKeysWithCategory,
} from './changes';

function isSameName(a, b) {
	return a.toLowerCase() === b.toLowerCase();
}

/**
 * The categories of the selected images.
 *
 * Checked for a category all of them have, mixed for one only some have.
 * Clicking a mixed one gives it to all, then to none, then back to the images
 * that had it.
 *
 * @param {Object}   props          - component props.
 * @param {Array}    props.images   - gallery images.
 * @param {Set}      props.selected - keys of the selected images.
 * @param {Object}   props.memory   - ref that outlives this list, which gives way to the choice of a place.
 * @param {Function} props.onChange - called with a list of `{ name, on, off }`.
 * @return {Element} component.
 */
export default function Categories({ images, selected, memory, onChange }) {
	const [search, setSearch] = useState('');
	const counts = useMemo(() => countCategories(images), [images]);

	// What the list remembers while the same images are selected: categories
	// taken off their last image, which stay listed, and who had a mixed one.
	const selection = [...selected].sort().join();

	if (memory.current.selection !== selection) {
		memory.current = { selection, names: [], mixed: new Map() };
	}

	const { mixed } = memory.current;
	const names = [
		...new Set([...memory.current.names, ...counts.keys()]),
	].sort(compareCategories);

	memory.current.names = names;

	const query = search.trim().toLowerCase();
	const shown = names.filter((name) => name.toLowerCase().includes(query));
	// A comma separates categories, as in the field of a single image.
	const typed = search
		.split(',')
		.map((name) => name.trim())
		.filter(Boolean)
		.map((name) =>
			names.includes(name)
				? name
				: names.find((item) => isSameName(item, name)) || name
		)
		.filter(
			(name, index, list) =>
				index === list.findIndex((item) => isSameName(item, name))
		);
	const isNew = typed.some((name) => !names.includes(name));

	const toggle = (name) => {
		const having = getKeysWithCategory(images, selected, name);

		if (having.size === selected.size) {
			onChange([{ name, off: selected }]);
		} else if (having.size || !mixed.has(name)) {
			if (having.size) {
				mixed.set(name, having);
			}
			onChange([{ name, on: selected }]);
		} else {
			onChange([{ name, on: mixed.get(name) }]);
			mixed.delete(name);
		}
	};

	const add = () => {
		if (!typed.length) {
			return;
		}

		onChange(typed.map((name) => ({ name, on: selected })));
		setSearch('');
		speak(
			sprintf(
				// translators: %1$s: categories, %2$d: number of images.
				_n(
					'%1$s added to %2$d image.',
					'%1$s added to %2$d images.',
					selected.size,
					'visual-portfolio'
				),
				typed.join(', '),
				selected.size
			)
		);
	};

	return (
		<div className="vpf-gallery-organizer__categories">
			<SearchControl
				__nextHasNoMarginBottom
				label={__('Search or add a category', 'visual-portfolio')}
				placeholder={__('Search or add', 'visual-portfolio')}
				value={search}
				onChange={setSearch}
				onKeyDown={(event) => {
					// Enter also picks a word from an input method.
					if (
						'Enter' === event.key &&
						!event.nativeEvent.isComposing
					) {
						event.preventDefault();
						add();
					}
				}}
			/>
			<div className="vpf-gallery-organizer__categories-list">
				{shown.map((name) => {
					const count = getKeysWithCategory(
						images,
						selected,
						name
					).size;
					const isMixed = count > 0 && count < selected.size;

					return (
						<CheckboxControl
							key={name}
							__nextHasNoMarginBottom
							label={
								<>
									<span>{name}</span>
									{isMixed ? (
										<span className="vpf-gallery-organizer__categories-count">
											{sprintf(
												// translators: %1$d: selected images that have the category, %2$d: selected images.
												__(
													'%1$d of %2$d',
													'visual-portfolio'
												),
												count,
												selected.size
											)}
										</span>
									) : null}
								</>
							}
							checked={count === selected.size}
							indeterminate={isMixed}
							onChange={() => toggle(name)}
						/>
					);
				})}
				{isNew ? (
					<Button
						className="vpf-gallery-organizer__categories-add"
						variant="tertiary"
						onClick={add}
					>
						{sprintf(
							// translators: %s: names of new categories, each in quotes.
							__('Add %s', 'visual-portfolio'),
							typed
								.map((name) =>
									sprintf(
										// translators: %s: name of a category.
										__('“%s”', 'visual-portfolio'),
										name
									)
								)
								.join(', ')
						)}
					</Button>
				) : null}
			</div>
		</div>
	);
}
