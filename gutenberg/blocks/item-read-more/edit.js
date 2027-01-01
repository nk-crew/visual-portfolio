/**
 * WordPress dependencies
 */
import {
	InspectorControls,
	RichText,
	useBlockEditingMode,
	useBlockProps,
} from '@wordpress/block-editor';
import {
	SelectControl,
	TextControl,
	ToggleControl,
} from '@wordpress/components';
import { __, isRTL } from '@wordpress/i18n';
import { ToolsPanel, ToolsPanelItem } from '../../components/tools-panel';
import { followsLink, getClickActions } from '../../utils/click-actions';
import {
	getResetAllValues,
	useToolsPanelDropdownMenuProps,
} from '../../utils/tools-panel';

export default function ItemReadMoreEdit({
	attributes: { text, showArrow, clickAction, rel, linkTarget },
	setAttributes,
	context: { 'vp/queryType': queryType },
}) {
	const dropdownMenuProps = useToolsPanelDropdownMenuProps();

	const blockProps = useBlockProps();
	const blockEditingMode = useBlockEditingMode();

	// A link that leads nowhere is not a link, and the front end renders the
	// same tag.
	const Label = 'none' === clickAction ? 'span' : 'a';

	return (
		<>
			{blockEditingMode === 'default' && (
				<InspectorControls>
					<ToolsPanel
						label={__('Settings', 'visual-portfolio')}
						dropdownMenuProps={dropdownMenuProps}
						resetAll={(filters) =>
							setAttributes(
								getResetAllValues(filters, {
									showArrow: false,
									clickAction: 'url',
									rel: '',
									linkTarget: '_self',
								})
							)
						}
					>
						<ToolsPanelItem
							label={__('Show arrow', 'visual-portfolio')}
							isShownByDefault
							hasValue={() => showArrow}
							onDeselect={() =>
								setAttributes({ showArrow: false })
							}
						>
							<ToggleControl
								label={__('Show arrow', 'visual-portfolio')}
								checked={showArrow}
								onChange={() =>
									setAttributes({
										showArrow: !showArrow,
									})
								}
							/>
						</ToolsPanelItem>
						<ToolsPanelItem
							label={__('On click', 'visual-portfolio')}
							isShownByDefault
							hasValue={() => 'url' !== clickAction}
							onDeselect={() =>
								setAttributes({ clickAction: 'url' })
							}
						>
							<SelectControl
								label={__('On click', 'visual-portfolio')}
								value={clickAction}
								options={getClickActions(
									queryType,
									clickAction
								)}
								onChange={(value) =>
									setAttributes({ clickAction: value })
								}
							/>
						</ToolsPanelItem>
						{followsLink(clickAction) && (
							<>
								<ToolsPanelItem
									label={__(
										'Open in new tab',
										'visual-portfolio'
									)}
									hasValue={() => linkTarget === '_blank'}
									onDeselect={() =>
										setAttributes({
											linkTarget: '_self',
										})
									}
								>
									<ToggleControl
										label={__(
											'Open in new tab',
											'visual-portfolio'
										)}
										checked={linkTarget === '_blank'}
										onChange={(value) =>
											setAttributes({
												linkTarget: value
													? '_blank'
													: '_self',
											})
										}
									/>
								</ToolsPanelItem>
								<ToolsPanelItem
									label={__('Link rel', 'visual-portfolio')}
									hasValue={() => !!rel}
									onDeselect={() =>
										setAttributes({ rel: '' })
									}
								>
									<TextControl
										label={__(
											'Link rel',
											'visual-portfolio'
										)}
										value={rel}
										onChange={(value) =>
											setAttributes({ rel: value })
										}
									/>
								</ToolsPanelItem>
							</>
						)}
					</ToolsPanel>
				</InspectorControls>
			)}
			<div {...blockProps}>
				<Label>
					<span className="vp-block-loop-label">
						<RichText
							identifier="text"
							tagName="span"
							aria-label={__(
								'“Read more” link text',
								'visual-portfolio'
							)}
							placeholder={__('Read more', 'visual-portfolio')}
							value={text}
							onChange={(newText) =>
								setAttributes({ text: newText })
							}
							allowedFormats={[]}
							withoutInteractiveFormatting
						/>
						{showArrow && (
							<span aria-hidden="true">
								{isRTL() ? ' ←' : ' →'}
							</span>
						)}
					</span>
				</Label>
			</div>
		</>
	);
}
