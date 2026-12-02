module.exports = {
	extends: '@nk-crew/plugin-toolkit/stylelint',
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
