const toolkit = require('@nk-crew/plugin-toolkit/stylelint');

// stylelint-scss 7 removed this rule, and Stylelint 18 fails on the toolkit's
// setting for it. Its successor, scss/load-partial-extension, stays off.
// Temporary: @nk-crew/plugin-toolkit 0.8.0 drops the rule, so remove this
// workaround when the toolkit is updated to it.
const { 'scss/at-import-partial-extension': _removed, ...rules } =
	toolkit.rules;

module.exports = {
	...toolkit,
	rules: {
		...rules,
		// The over-the-slides mixin wraps its content in a selector, which the
		// rule cannot see.
		'nesting-selector-no-missing-scoping-root': null,
	},
	overrides: [
		{
			files: ['gutenberg/**/*.scss'],
			rules: {
				'declaration-property-value-disallowed-list': [
					{
						'/.*/': [
							/\bvar\(\s*--vp-(?:color-[\w-]+|border-radius|(?:interactive__)?transition-(?:duration|easing)|items__gap(?:-vertical)?|elements__gap|images__object-(?:fit|position)|wrap__min-height|spinner(?:__(?:color|size|border-size|speed)|--background__(?:color|opacity)))\s*\)/i,
						],
					},
					{
						message:
							'Provide a fallback for variables from the legacy main stylesheet.',
					},
				],
			},
		},
	],
};
