const scopeSwiperCss = require('./build-tools/scope-swiper-css');
/**
 * External Dependencies
 */
const path = require('path');

const cssnano = require('cssnano');
const glob = require('glob');
const DependencyExtractionWebpackPlugin = require('@wordpress/dependency-extraction-webpack-plugin');
const defaultConfig = require('@wordpress/scripts/config/webpack.config');
const FileManagerPlugin = require('filemanager-webpack-plugin');
const RemoveEmptyScriptsPlugin = require('webpack-remove-empty-scripts');
const TerserPlugin = require('terser-webpack-plugin');

const isProduction = process.env.NODE_ENV === 'production';
const isQuietBuild = process.env.VP_QUIET === '1';

// Some hosts run Apache mod_substitute with the default 1MB line limit on
// responses. Minified bundles can exceed that as a single line and break
// the block editor script on those servers.
const MAX_MINIFIED_LINE_LENGTH = 500000;

const JS_ENTRY_PATTERNS = [
	'./assets/js/**/*.js',
	'./assets/admin/js/**/*.js',
	'./gutenberg/**/view.js',
	'./gutenberg/blocks/item-template/justified-paint.js',
	'./gutenberg/blocks/item-template/timelines.js',
	'./gutenberg/index.js',
	'./gutenberg/custom-post-meta.js',
	'./gutenberg/layouts-editor.js',
];

// Interactivity API stores are ES modules, and webpack emits one format per
// compilation - these entries build in a second, module-output one.
//
// Listed one by one rather than globbed: `JS_ENTRY_PATTERNS` already sweeps up
// every `view.js` as a classic script, and a block that wants a module has to
// say so here. Miss the line and the file still builds - as a classic script
// `wp_register_script_module()` cannot load.
const JS_MODULE_ENTRY_PATTERNS = [
	'./gutenberg/blocks/loop/view.js',
	'./gutenberg/blocks/item-cover/view.js',
	'./gutenberg/blocks/item-template/view.js',
	'./gutenberg/blocks/item-template/layouts-view.js',
];

const CSS_ENTRY_PATTERNS = [
	'./assets/css/**/*.scss',
	'./assets/admin/css/**/*.scss',
	'./templates/**/style.scss',
	'./gutenberg/blocks/**/style.scss',
	'./gutenberg/blocks/**/editor.scss',
	'./gutenberg/blocks/item-template/carousel.scss',
];

const WATCH_IGNORED = [
	'**/templates/**/*.css',
	'**/templates/**/*.css.map',
	'**/templates/**/*.js',
	'**/templates/**/*.js.map',
	'**/templates/**/*.asset.php',
	'**/vendor/**',
];

const QUIET_BUILD_WARNING_PATTERNS = [
	/Deprecation Warning/i,
	/Sass @import rules are deprecated/i,
];

const swiperCssPattern = /[\\/]node_modules[\\/]swiper[\\/].*\.css$/;
const cssRule = defaultConfig.module.rules.find((rule) =>
	rule.test?.test('style.css')
);
const scopedSwiperCssRule = {
	...cssRule,
	test: swiperCssPattern,
	use: [
		...cssRule.use,
		{
			loader: require.resolve('postcss-loader'),
			options: {
				postcssOptions: {
					config: false,
					plugins: [scopeSwiperCss('vp-swiper')],
				},
			},
		},
	],
};
cssRule.exclude = swiperCssPattern;
defaultConfig.module.rules.push(scopedSwiperCssRule);

const vendorFiles = [
	{
		source: 'node_modules/swiper/swiper-bundle.min.js',
		destination: 'assets/vendor/swiper/swiper-bundle.min.js',
	},
	{
		source: 'node_modules/swiper/swiper-bundle.min.js.map',
		destination: 'assets/vendor/swiper/swiper-bundle.min.js.map',
	},
	{
		source: 'node_modules/swiper/swiper-bundle.min.css',
		destination: 'assets/vendor/swiper/swiper-bundle.min.css',
	},
	{
		source: 'node_modules/@fancyapps/fancybox/dist/jquery.fancybox.min.js',
		destination: 'assets/vendor/fancybox/dist/jquery.fancybox.min.js',
	},
	{
		source: 'node_modules/@fancyapps/fancybox/dist/jquery.fancybox.min.css',
		destination: 'assets/vendor/fancybox/dist/jquery.fancybox.min.css',
	},
	{
		source: 'node_modules/flickr-justified-gallery/dist/fjGallery.min.js',
		destination:
			'assets/vendor/flickr-justified-gallery/dist/fjGallery.min.js',
	},
	{
		source: 'node_modules/flickr-justified-gallery/dist/fjGallery.min.js.map',
		destination:
			'assets/vendor/flickr-justified-gallery/dist/fjGallery.min.js.map',
	},
	{
		source: 'node_modules/flickr-justified-gallery/dist/fjGallery.css',
		destination:
			'assets/vendor/flickr-justified-gallery/dist/fjGallery.css',
	},
	{
		source: 'node_modules/isotope-layout/dist/isotope.pkgd.min.js',
		destination: 'assets/vendor/isotope-layout/dist/isotope.pkgd.min.js',
	},
	{
		source: 'node_modules/lazysizes/lazysizes.min.js',
		destination: 'assets/vendor/lazysizes/lazysizes.min.js',
	},
	{
		source: 'node_modules/photoswipe/dist/photoswipe.min.js',
		destination: 'assets/vendor/photoswipe/dist/photoswipe.min.js',
	},
	{
		source: 'node_modules/photoswipe/dist/photoswipe-ui-default.min.js',
		destination:
			'assets/vendor/photoswipe/dist/photoswipe-ui-default.min.js',
	},
	{
		source: 'node_modules/photoswipe/dist/photoswipe.css',
		destination: 'assets/vendor/photoswipe/dist/photoswipe.css',
	},
	{
		source: 'node_modules/photoswipe/dist/default-skin/default-skin.css',
		destination:
			'assets/vendor/photoswipe/dist/default-skin/default-skin.css',
	},
	{
		source: 'node_modules/photoswipe/dist/default-skin/default-skin.png',
		destination:
			'assets/vendor/photoswipe/dist/default-skin/default-skin.png',
	},
	{
		source: 'node_modules/photoswipe/dist/default-skin/default-skin.svg',
		destination:
			'assets/vendor/photoswipe/dist/default-skin/default-skin.svg',
	},
	{
		source: 'node_modules/photoswipe/dist/default-skin/preloader.gif',
		destination: 'assets/vendor/photoswipe/dist/default-skin/preloader.gif',
	},
	{
		source: 'node_modules/@reuse-sh/carousel/dist/browser/carousel.js',
		destination: 'assets/vendor/reuse-carousel/carousel.js',
	},
	{
		source: 'node_modules/@reuse-sh/carousel/dist/styles.css',
		destination: 'assets/vendor/reuse-carousel/styles.css',
	},
	{
		source: 'node_modules/@reuse-sh/carousel/LICENSE',
		destination: 'assets/vendor/reuse-carousel/LICENSE',
	},
	{
		source: 'node_modules/simplebar/dist/simplebar.min.js',
		destination: 'assets/vendor/simplebar/dist/simplebar.min.js',
	},
	{
		source: 'node_modules/simplebar/dist/simplebar.min.css',
		destination: 'assets/vendor/simplebar/dist/simplebar.min.css',
	},
	{
		source: 'assets/admin/images',
		destination: 'build/assets/admin/images',
	},
	{
		source: 'assets/images',
		destination: 'build/assets/images',
	},
];

function normalizePath(filePath) {
	return filePath.split(path.win32.sep).join(path.posix.sep);
}

function createEntries(patterns, extension, shouldInclude = () => true) {
	return glob.sync(patterns, { nodir: true }).reduce((entries, entry) => {
		if (!shouldInclude(entry)) {
			return entries;
		}

		const name = entry.slice(0, -extension.length);

		entries[name] = path.resolve(process.cwd(), entry);

		return entries;
	}, {});
}

// A leading underscore marks a file that is imported rather than served: SCSS
// partials, and the JavaScript one bundle shares with another.
function isPartial(entry) {
	return path.basename(entry).startsWith('_');
}

function isSvgRule(rule) {
	return rule.test instanceof RegExp && rule.test.test('file.svg');
}

function disableCssLoaderUrls(rules) {
	return rules.map((rule) => {
		if (!Array.isArray(rule.use)) {
			return rule;
		}

		function isCssLoader(loader) {
			return (
				'object' === typeof loader &&
				!!loader.loader &&
				/(^|[\\/])css-loader[\\/]dist[\\/]cjs\.js$/.test(loader.loader)
			);
		}

		const hasCssLoader = rule.use.some((loader) => isCssLoader(loader));

		if (!hasCssLoader) {
			return rule;
		}

		return {
			...rule,
			use: rule.use.map((loader) => {
				if ('string' === typeof loader || !isCssLoader(loader)) {
					return loader;
				}

				return {
					...loader,
					options: {
						...loader.options,
						url: false,
					},
				};
			}),
		};
	});
}

function patchPostCssLoaderOptions(rules) {
	if (!isProduction) {
		return rules;
	}

	// Keep WordPress' default PostCSS pipeline, but replace cssnano with a
	// version that does not run SVGO on inline CSS SVGs. Without this override,
	// production builds rewrite data:image/svg+xml URLs and break icons such as
	// the Visual Portfolio logo in the WordPress admin menu.
	return rules.map((rule) => {
		if (!Array.isArray(rule.use)) {
			return rule;
		}

		return {
			...rule,
			use: rule.use.map((loader) => {
				if (
					'string' === typeof loader ||
					!loader.loader ||
					!loader.loader.includes('postcss-loader') ||
					!loader.options?.postcssOptions
				) {
					return loader;
				}

				const postcssOptions = loader.options.postcssOptions;
				const plugins = Array.isArray(postcssOptions.plugins)
					? postcssOptions.plugins.filter(
							(plugin) =>
								!(
									plugin &&
									'object' === typeof plugin &&
									Array.isArray(plugin.plugins) &&
									plugin.version
								)
						)
					: [];

				return {
					...loader,
					options: {
						...loader.options,
						postcssOptions: {
							...postcssOptions,
							plugins: [
								...plugins,
								cssnano({
									preset: [
										'default',
										{
											discardComments: {
												removeAll: true,
											},
											svgo: false,
										},
									],
								}),
							],
						},
					},
				};
			}),
		};
	});
}

function retargetBabelForModules(rules) {
	// A script module is only ever fetched by a browser that supports
	// `<script type="module">`, and the project Babel config targets far below
	// that. Down there generators become regenerator calls, which the
	// Interactivity API rejects - it dispatches actions by recognising a real
	// `GeneratorFunction`.
	return rules.map((rule) => {
		if (!Array.isArray(rule.use)) {
			return rule;
		}

		return {
			...rule,
			use: rule.use.map((loader) => {
				if (
					'string' === typeof loader ||
					!loader.loader ||
					!loader.loader.includes('babel-loader')
				) {
					return loader;
				}

				return {
					...loader,
					options: {
						...loader.options,
						babelrc: false,
						configFile: false,
						presets: [
							[
								require.resolve('@babel/preset-env'),
								{
									bugfixes: true,
									modules: false,
									targets: { esmodules: true },
								},
							],
						],
					},
				};
			}),
		};
	});
}

// The editor mounts one block icon in several places at once, some of them
// hidden, such as the drag chip. An id repeated across those copies makes every
// `url(#id)` resolve to the first copy in the document, and a gradient in a
// `display: none` copy paints nothing. So an SVG that defines ids gets a prefix
// unique to each rendered instance. `useInstanceId` counts per component, so the
// prefix also carries the file name to keep two icons apart.
function svgComponentTemplate(variables, { options, tpl }) {
	const attributes = [];

	(function collectAttributes(node) {
		if ('JSXElement' !== node.type) {
			return;
		}

		node.openingElement.attributes.forEach((attribute) => {
			if (
				'JSXAttribute' === attribute.type &&
				'StringLiteral' === attribute.value?.type
			) {
				attributes.push(attribute);
			}
		});
		node.children.forEach(collectAttributes);
	})(variables.jsx);

	const ids = attributes
		.filter((attribute) => 'id' === attribute.name.name)
		.map((attribute) => attribute.value.value);

	if (!ids.length) {
		return tpl`
${variables.imports};

${variables.interfaces};

const ${variables.componentName} = (${variables.props}) => (
	${variables.jsx}
);

${variables.exports};
`;
	}

	attributes.forEach((attribute) => {
		const value = attribute.value.value;
		const prefixed =
			'id' === attribute.name.name
				? `\${idPrefix}${value}`
				: value.replace(/(?<=url\(#|^#)[^)]+/g, (id) =>
						ids.includes(id) ? `\${idPrefix}${id}` : id
					);

		if (prefixed !== value) {
			attribute.value = {
				type: 'JSXExpressionContainer',
				expression: tpl(`\`${prefixed}\`;`).expression,
			};
		}
	});

	const fileName = path
		.basename(options.state.filePath, '.svg')
		.replace(/[^\w-]/g, '-');
	const instancePrefix = tpl(`'vpf-${fileName}';`).expression;

	return tpl`
${variables.imports};
import { useInstanceId } from '@wordpress/compose';

${variables.interfaces};

const ${variables.componentName} = (${variables.props}) => {
	const idPrefix = useInstanceId(${variables.componentName}, ${instancePrefix}) + '-';

	return ${variables.jsx};
};

${variables.exports};
`;
}

function createSvgRules() {
	return [
		{
			test: /\.svg$/,
			type: 'javascript/auto',
			use: [
				{
					loader: '@svgr/webpack',
					options: {
						template: svgComponentTemplate,
						svgoConfig: {
							plugins: [
								{
									name: 'preset-default',
									params: {
										overrides: {
											removeViewBox: false,
										},
									},
								},
							],
						},
					},
				},
				{
					loader: 'url-loader',
				},
			],
		},
	];
}

function transformDevServerProxy(proxy, fallbackTarget) {
	if (!proxy || Array.isArray(proxy) || 'object' !== typeof proxy) {
		return proxy;
	}

	return Object.entries(proxy).map(([context, options]) => ({
		context: [context],
		target: options.target || options.router || fallbackTarget,
		...options,
	}));
}

function shouldIgnorePerformanceHint(assetFilename) {
	return !assetFilename.startsWith('gutenberg/');
}

function isTemplateStyleChunk(normalizedChunkName, cacheGroupKey) {
	return (
		'style' === cacheGroupKey &&
		(normalizedChunkName.includes('templates/') ||
			normalizedChunkName.includes('admin/css/') ||
			normalizedChunkName.includes('gutenberg/'))
	);
}

function getStyleChunkName(_, chunks, cacheGroupKey) {
	if (!chunks.length) {
		return cacheGroupKey;
	}

	const selectedChunk = chunks[chunks.length > 1 ? 1 : 0];
	const chunkName = selectedChunk.name;

	if (chunks.length > 1) {
		const combinedChunkName = chunks
			.map((chunk) => path.basename(chunk.name))
			.sort()
			.join('-');

		return `${path.dirname(
			chunkName
		)}/${cacheGroupKey}-${combinedChunkName}`;
	}

	if ('style' === cacheGroupKey && chunkName.includes('layouts-editor')) {
		return `${path.dirname(chunkName)}/${cacheGroupKey}-${path.basename(
			chunkName
		)}`;
	}

	const normalizedChunkName = normalizePath(chunkName);

	if (isTemplateStyleChunk(normalizedChunkName, cacheGroupKey)) {
		return `${path.dirname(chunkName)}/${path.basename(chunkName)}`;
	}

	return `${path.dirname(chunkName)}/${cacheGroupKey}-${path.basename(
		chunkName
	)}`;
}

function shouldIgnoreQuietWarning(warning) {
	return QUIET_BUILD_WARNING_PATTERNS.some((pattern) =>
		pattern.test(warning?.message || '')
	);
}

function createProductionMinimizers() {
	return [
		new TerserPlugin({
			parallel: true,
			terserOptions: {
				format: {
					comments: /translators:/i,
					max_line_len: MAX_MINIFIED_LINE_LENGTH,
				},
				compress: {
					passes: 2,
				},
				mangle: {
					reserved: ['__', '_n', '_nx', '_x'],
				},
			},
			extractComments: false,
		}),
	];
}

function wrapLongMinifiedLines(source, maxLineLength) {
	return source
		.split('\n')
		.map((line) => {
			if (line.length <= maxLineLength) {
				return line;
			}

			const parts = [];
			let start = 0;

			while (line.length - start > maxLineLength) {
				const windowEnd = start + maxLineLength;
				const lastSemi = line.lastIndexOf(';', windowEnd - 1);

				if (lastSemi >= start) {
					parts.push(line.slice(start, lastSemi + 1));
					start = lastSemi + 1;
					continue;
				}

				// No semicolon in the window: break at the next one, or hard-split.
				const nextSemi = line.indexOf(';', windowEnd);

				if (nextSemi === -1) {
					parts.push(line.slice(start, windowEnd));
					start = windowEnd;
				} else {
					parts.push(line.slice(start, nextSemi + 1));
					start = nextSemi + 1;
				}
			}

			if (start < line.length) {
				parts.push(line.slice(start));
			}

			return parts.join('\n');
		})
		.join('\n');
}

class WrapLongMinifiedLinesPlugin {
	constructor(options = {}) {
		this.maxLineLength = options.maxLineLength || MAX_MINIFIED_LINE_LENGTH;
		this.test = options.test || /\.js$/;
		// Run after file-loader / asset modules have emitted Ace workers.
		this.stageName = options.stageName || 'PROCESS_ASSETS_STAGE_REPORT';
	}

	apply(compiler) {
		compiler.hooks.thisCompilation.tap(
			'WrapLongMinifiedLinesPlugin',
			(compilation) => {
				const stage =
					compilation[this.stageName] ??
					compilation.PROCESS_ASSETS_STAGE_REPORT;

				compilation.hooks.processAssets.tap(
					{
						name: 'WrapLongMinifiedLinesPlugin',
						stage,
					},
					(assets) => {
						const { RawSource } = compiler.webpack.sources;

						Object.keys(assets).forEach((assetName) => {
							if (!this.test.test(assetName)) {
								return;
							}

							const source = assets[assetName]
								.source()
								.toString();
							const hasLongLine = source
								.split('\n')
								.some(
									(line) => line.length > this.maxLineLength
								);

							if (!hasLongLine) {
								return;
							}

							compilation.updateAsset(
								assetName,
								new RawSource(
									wrapLongMinifiedLines(
										source,
										this.maxLineLength
									)
								)
							);
						});
					}
				);
			}
		);
	}
}

const entryAssetsJsModule = createEntries(JS_MODULE_ENTRY_PATTERNS, '.js');
const moduleEntryNames = Object.keys(entryAssetsJsModule);

const entryAssetsJs = createEntries(
	JS_ENTRY_PATTERNS,
	'.js',
	(entry) =>
		!isPartial(entry) &&
		!moduleEntryNames.includes(entry.slice(0, -'.js'.length))
);
const entryAssetsCss = createEntries(
	CSS_ENTRY_PATTERNS,
	'.scss',
	(entry) => !isPartial(entry)
);

// Both compilations write into `build/`, so the one that cleans it has to leave
// the other one's output alone - and only that, so a source map left behind by
// a watch build is still swept up.
const moduleOutputFiles = moduleEntryNames.flatMap((name) => [
	`${name}.js`,
	`${name}.asset.php`,
]);

// Written by the admin pages compilation, see `adminPagesConfig`.
const ADMIN_PAGES_OUTPUT = /^assets\/admin\/pages\//;

function shouldKeepOnClean(asset) {
	return (
		/^(fonts|images)\//.test(asset) ||
		ADMIN_PAGES_OUTPUT.test(asset) ||
		moduleOutputFiles.includes(asset)
	);
}

const defaultRules = patchPostCssLoaderOptions(
	disableCssLoaderUrls(defaultConfig.module.rules)
)
	.filter((rule) => !isSvgRule(rule))
	.concat(createSvgRules());

const splitChunks = defaultConfig.optimization?.splitChunks || {};
const cacheGroups = splitChunks.cacheGroups || {};

const newConfig = {
	...defaultConfig,
	entry: {
		...entryAssetsJs,
		...entryAssetsCss,
	},
	output: {
		...defaultConfig.output,
		cssChunkFilename: '[name].css?ver=[contenthash]',
		clean: {
			keep: shouldKeepOnClean,
		},
		// webpack derives these from the browserslist target and would put
		// `Object.hasOwn` and `||=` into the runtime of bundles Babel keeps ES5.
		environment: {
			...defaultConfig.output.environment,
			hasOwn: false,
			logicalAssignment: false,
		},
	},
	infrastructureLogging: isQuietBuild
		? {
				...(defaultConfig.infrastructureLogging || {}),
				level: 'error',
			}
		: defaultConfig.infrastructureLogging,
	stats: 'minimal',
	performance: {
		assetFilter: shouldIgnorePerformanceHint,
	},
	module: {
		...defaultConfig.module,
		rules: defaultRules,
	},
	plugins: [
		...defaultConfig.plugins,
		new FileManagerPlugin({
			events: {
				onEnd: {
					copy: [
						{
							source: 'build/templates',
							destination: 'templates',
							options: {
								flat: false,
								preserveTimestamps: true,
								overwrite: true,
								force: true,
							},
						},
						...vendorFiles,
					],
					delete: [
						'build/templates',
						'templates/**/*.css.map',
						'templates/**/*.js',
						'templates/**/*.js.map',
						'templates/**/*.asset.php',
					],
				},
			},
			runOnceInWatchMode: false,
			runTasksInSeries: true,
		}),
	].filter(Boolean),
	ignoreWarnings: isQuietBuild ? [shouldIgnoreQuietWarning] : undefined,
	watchOptions: {
		ignored: WATCH_IGNORED,
	},
	optimization: {
		...defaultConfig.optimization,
		...(isProduction ? { minimizer: createProductionMinimizers() } : {}),
		splitChunks: {
			...splitChunks,
			cacheGroups: {
				...cacheGroups,
				// Keeps Ace inside the lazily loaded `gutenberg/code-editor` chunk
				// instead of an id-named vendor chunk outside `build/gutenberg/`.
				defaultVendors: false,
				style: {
					type: 'css/mini-extract',
					test(module) {
						const resource = module.nameForCondition?.();

						if (!resource) {
							return false;
						}

						const normalizedResource = normalizePath(resource);

						if (
							normalizedResource.includes(
								'/gutenberg/components/'
							)
						) {
							return false;
						}

						return /[\\/]style(\.module)?\.(sc|sa|c)ss$/.test(
							resource
						);
					},
					chunks: 'all',
					enforce: true,
					name: getStyleChunkName,
				},
			},
		},
	},
};

if (isProduction) {
	newConfig.plugins = [
		new RemoveEmptyScriptsPlugin(),
		new WrapLongMinifiedLinesPlugin({
			test: /gutenberg\/.*\.js$/,
		}),
		...newConfig.plugins,
	];
}

if (!isProduction) {
	const devServerHost = newConfig.devServer?.host || 'localhost';
	const devServerPort = newConfig.devServer?.port || 8887;
	const devServerProtocol =
		newConfig.devServer?.server === 'https' ? 'https' : 'http';
	const fallbackTarget = `${devServerProtocol}://${devServerHost}:${devServerPort}`;

	newConfig.devServer = {
		...newConfig.devServer,
		allowedHosts: 'all',
		proxy: transformDevServerProxy(
			newConfig.devServer?.proxy,
			fallbackTarget
		),
	};

	// Fix HMR is not working with multiple entries.
	// @thanks https://github.com/webpack/webpack-dev-server/issues/2792#issuecomment-806983882
	newConfig.optimization.runtimeChunk = 'single';
}

const moduleConfig = {
	...defaultConfig,
	entry: entryAssetsJsModule,
	experiments: {
		...defaultConfig.experiments,
		outputModule: true,
	},
	output: {
		...defaultConfig.output,
		module: true,
		chunkFormat: 'module',
		environment: {
			...defaultConfig.output.environment,
			module: true,
		},
		library: {
			...defaultConfig.output.library,
			type: 'module',
		},
		// The script compilation cleans `build/`, see `shouldKeepOnClean()`.
		clean: false,
	},
	infrastructureLogging: newConfig.infrastructureLogging,
	stats: 'minimal',
	performance: {
		assetFilter: shouldIgnorePerformanceHint,
	},
	module: {
		...defaultConfig.module,
		rules: retargetBabelForModules(defaultRules),
	},
	// A fresh extraction plugin instead of the shared one: it reads the output
	// format from the compiler it is applied to, so the script compilation's
	// instance would externalize `@wordpress/*` as globals instead of imports.
	plugins: [new DependencyExtractionWebpackPlugin()],
	ignoreWarnings: isQuietBuild ? [shouldIgnoreQuietWarning] : undefined,
	watchOptions: {
		ignored: WATCH_IGNORED,
	},
	optimization: {
		...defaultConfig.optimization,
		...(isProduction ? { minimizer: createProductionMinimizers() } : {}),
		// A script module cannot import a shared webpack runtime chunk.
		runtimeChunk: false,
	},
	// Keeps the dev server from injecting its classic client entry and the HMR
	// plugin into a module build; watching and rebuilding still happen.
	devServer: false,
};

// Plugin admin pages are React pages on WordPress's own components. DataViews
// and the packages it is built on are not scripts WordPress registers, so
// they are bundled; a dependency on an unregistered handle would keep
// WordPress from loading the page's script at all.
const ADMIN_PAGE_BUNDLED = [
	'@wordpress/dataviews',
	'@wordpress/react-inert-value',
	'@wordpress/theme',
	'@wordpress/ui',
];

const adminPagesConfig = {
	...defaultConfig,
	entry: {
		'assets/admin/pages/saved-layouts':
			'./assets/admin/pages/saved-layouts/index.js',
	},
	output: {
		...defaultConfig.output,
		// The script compilation cleans `build/`, see `shouldKeepOnClean()`.
		clean: false,
	},
	infrastructureLogging: newConfig.infrastructureLogging,
	stats: 'minimal',
	performance: {
		assetFilter: shouldIgnorePerformanceHint,
	},
	module: {
		...defaultConfig.module,
		rules: [
			...defaultRules,
			// DataViews marks itself free of side effects, so an import of its
			// built stylesheet would be dropped.
			{
				test: /[\\/]@wordpress[\\/][^\\/]+[\\/]build-style[\\/][^\\/]+\.css$/,
				sideEffects: true,
			},
		],
	},
	plugins: [
		...defaultConfig.plugins.filter(
			(plugin) =>
				plugin?.constructor?.name !==
				'DependencyExtractionWebpackPlugin'
		),
		new DependencyExtractionWebpackPlugin({
			requestToExternal: (request) =>
				ADMIN_PAGE_BUNDLED.some(
					(name) => request === name || request.startsWith(`${name}/`)
				)
					? false
					: undefined,
		}),
	],
	optimization: {
		...defaultConfig.optimization,
		...(isProduction ? { minimizer: createProductionMinimizers() } : {}),
		splitChunks: false,
		runtimeChunk: false,
	},
	devServer: false,
};

module.exports = [newConfig, moduleConfig, adminPagesConfig];
