/**
 * WordPress dependencies
 */
import {
	BlockControls,
	HeadingLevelDropdown,
	InspectorControls,
	useBlockEditingMode,
	useBlockProps,
} from '@wordpress/block-editor';
import {
	ExternalLink,
	SelectControl,
	TextControl,
	ToggleControl,
} from '@wordpress/components';
import { createInterpolateElement } from '@wordpress/element';
import { decodeEntities } from '@wordpress/html-entities';
import { __ } from '@wordpress/i18n';
import { ToolsPanel, ToolsPanelItem } from '../../components/tools-panel';
import { followsLink, getClickActions } from '../../utils/click-actions';
import {
	getResetAllValues,
	useToolsPanelDropdownMenuProps,
} from '../../utils/tools-panel';
import { useIsPreview } from '../../utils/use-is-preview';

export default function ItemTitleEdit({
	attributes,
	setAttributes,
	context: {
		'vp/itemTitle': itemTitle,
		'vp/itemNumber': itemNumber,
		'vp/itemUrl': itemUrl,
		'vp/queryType': queryType,
	},
}) {
	const dropdownMenuProps = useToolsPanelDropdownMenuProps();

	const { level, levelOptions, rel, linkTarget } = attributes;

	// A title saved before the click action existed keeps meaning what its link
	// toggle said - only an unset action falls back to it.
	const clickAction =
		attributes.clickAction ?? (attributes.isLink ? 'url' : 'none');

	const TagName = level === 0 ? 'p' : `h${level}`;
	const blockProps = useBlockProps();
	const blockEditingMode = useBlockEditingMode();

	// The placeholder stands in on the item being edited and nowhere else:
	// the read-only copies of the item, and every other preview, show what
	// the page will show - and an item without a title shows nothing.
	const isPreview = useIsPreview();
	const title = itemTitle
		? decodeEntities(itemTitle)
		: isPreview
			? ''
			: __('Gallery item title', 'visual-portfolio');

	if (!title) {
		return null;
	}

	const styles = attributes.className?.split(/\s+/);
	const numbered = styles?.includes('is-style-vp-numbered');
	const text =
		numbered || styles?.includes('is-style-vp-underline') ? (
			<span className="vp-item-title-text">{title}</span>
		) : (
			title
		);

	const content =
		'none' === clickAction ? (
			text
		) : (
			// Inert in the editor - it only carries the link styling.
			<a
				href={('url' === clickAction && itemUrl) || '#'}
				target={linkTarget}
				rel={rel}
				onClick={(event) => event.preventDefault()}
			>
				{text}
			</a>
		);

	return (
		<>
			{blockEditingMode === 'default' && (
				<>
					<BlockControls group="block">
						<HeadingLevelDropdown
							value={level}
							options={levelOptions}
							onChange={(newLevel) =>
								setAttributes({ level: newLevel })
							}
						/>
					</BlockControls>
					<InspectorControls>
						<ToolsPanel
							label={__('Settings', 'visual-portfolio')}
							dropdownMenuProps={dropdownMenuProps}
							resetAll={(filters) =>
								setAttributes(
									getResetAllValues(filters, {
										clickAction: 'none',
										isLink: false,
										rel: '',
										linkTarget: '_self',
									})
								)
							}
						>
							<ToolsPanelItem
								label={__('On click', 'visual-portfolio')}
								isShownByDefault
								hasValue={() => 'none' !== clickAction}
								onDeselect={() =>
									setAttributes({ clickAction: 'none' })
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
										isShownByDefault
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
										label={__(
											'Link relation',
											'visual-portfolio'
										)}
										isShownByDefault
										hasValue={() => !!rel}
										onDeselect={() =>
											setAttributes({ rel: '' })
										}
									>
										<TextControl
											label={__(
												'Link relation',
												'visual-portfolio'
											)}
											help={createInterpolateElement(
												__(
													'The <a>Link Relation</a> attribute defines the relationship between a linked resource and the current document.',
													'visual-portfolio'
												),
												{
													a: (
														<ExternalLink href="https://developer.mozilla.org/docs/Web/HTML/Attributes/rel" />
													),
												}
											)}
											value={rel}
											onChange={(newRel) =>
												setAttributes({ rel: newRel })
											}
										/>
									</ToolsPanelItem>
								</>
							)}
						</ToolsPanel>
					</InspectorControls>
				</>
			)}
			<TagName {...blockProps}>
				{numbered && itemNumber > 0 ? (
					<span className="vp-numbered-title">
						<span className="vp-item-number">
							{String(itemNumber).padStart(2, '0')}
						</span>
						{content}
					</span>
				) : (
					content
				)}
			</TagName>
		</>
	);
}
