import { RangeControl, SelectControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

import { ToolsPanel, ToolsPanelItem } from '../../components/tools-panel';
import { getResetAllValues } from '../../utils/tools-panel';

const LAST_ROW_OPTIONS = [
	{ label: __('Left', 'visual-portfolio'), value: 'left' },
	{ label: __('Center', 'visual-portfolio'), value: 'center' },
	{ label: __('Right', 'visual-portfolio'), value: 'right' },
	{ label: __('Justify', 'visual-portfolio'), value: 'justify' },
	{ label: __('Hide', 'visual-portfolio'), value: 'hide' },
];

/**
 * Settings of a justified gallery.
 *
 * @param {Object}   props                   - component props.
 * @param {Object}   props.attributes        - block attributes.
 * @param {Function} props.setAttributes     - attributes setter.
 * @param {Object}   props.dropdownMenuProps - where the menu of the panel opens.
 * @return {Element} component.
 */
export default function JustifiedPanel({
	attributes,
	setAttributes,
	dropdownMenuProps,
}) {
	const {
		justifiedRowHeight,
		justifiedRowHeightTolerance,
		justifiedMaxRowsCount,
		justifiedLastRow,
	} = attributes;

	return (
		<ToolsPanel
			label={__('Justified', 'visual-portfolio')}
			dropdownMenuProps={dropdownMenuProps}
			resetAll={(filters) =>
				setAttributes(
					getResetAllValues(filters, {
						justifiedRowHeight: 320,
						justifiedRowHeightTolerance: 0.25,
						justifiedMaxRowsCount: 0,
						justifiedLastRow: 'left',
					})
				)
			}
		>
			<ToolsPanelItem
				isShownByDefault
				hasValue={() => 320 !== justifiedRowHeight}
				label={__('Row height', 'visual-portfolio')}
				onDeselect={() => setAttributes({ justifiedRowHeight: 320 })}
			>
				<RangeControl
					label={__('Row height', 'visual-portfolio')}
					help={__(
						'The height every row aims for.',
						'visual-portfolio'
					)}
					value={justifiedRowHeight}
					onChange={(value) =>
						setAttributes({ justifiedRowHeight: value })
					}
					min={40}
					max={800}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => 0.25 !== justifiedRowHeightTolerance}
				label={__('Row height tolerance', 'visual-portfolio')}
				onDeselect={() =>
					setAttributes({ justifiedRowHeightTolerance: 0.25 })
				}
			>
				<RangeControl
					label={__('Row height tolerance', 'visual-portfolio')}
					help={__(
						'How far a row may drift from that height to keep items uncropped.',
						'visual-portfolio'
					)}
					value={justifiedRowHeightTolerance}
					onChange={(value) =>
						setAttributes({ justifiedRowHeightTolerance: value })
					}
					min={0}
					max={1}
					step={0.05}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => 0 !== justifiedMaxRowsCount}
				label={__('Maximum rows', 'visual-portfolio')}
				onDeselect={() => setAttributes({ justifiedMaxRowsCount: 0 })}
			>
				<RangeControl
					label={__('Maximum rows', 'visual-portfolio')}
					help={__(
						'Zero shows every row the items make.',
						'visual-portfolio'
					)}
					value={justifiedMaxRowsCount}
					onChange={(value) =>
						setAttributes({ justifiedMaxRowsCount: value })
					}
					min={0}
					max={20}
				/>
			</ToolsPanelItem>

			<ToolsPanelItem
				hasValue={() => 'left' !== justifiedLastRow}
				label={__('Last row', 'visual-portfolio')}
				onDeselect={() => setAttributes({ justifiedLastRow: 'left' })}
			>
				<SelectControl
					label={__('Last row', 'visual-portfolio')}
					help={__(
						'What happens to a row that has too few items to fill it.',
						'visual-portfolio'
					)}
					value={justifiedLastRow}
					options={LAST_ROW_OPTIONS}
					onChange={(value) =>
						setAttributes({ justifiedLastRow: value })
					}
				/>
			</ToolsPanelItem>
		</ToolsPanel>
	);
}
