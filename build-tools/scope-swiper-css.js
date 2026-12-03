const selectorParser = require('postcss-selector-parser');

module.exports = (scopeClass) => ({
	postcssPlugin: 'scope-swiper',
	Once(root) {
		const scope = `.${scopeClass}`;
		const external = `${scope} .swiper:not(${scope}), ${scope} .swiper:not(${scope}) *, ${scope} .swiper-container:not(${scope}), ${scope} .swiper-container:not(${scope}) *`;
		const guard = selectorParser().astSync(`:not(:where(${external}))`)
			.first.first;
		const nestedGuard = selectorParser().astSync(
			`:where(:is(${scope}, ${scope} *):not(${external}))`
		).first.first;
		root.walkRules((rule) => {
			if (
				rule.parent.type === 'atrule' &&
				/keyframes$/.test(rule.parent.name)
			)
				return;
			let ancestor = rule.parent;
			while (ancestor.type === 'atrule') ancestor = ancestor.parent;
			const nested = ancestor.type === 'rule';
			const targetGuard = nested ? nestedGuard : guard;
			const selectors = [];
			selectorParser((parsed) => {
				parsed.each((selector) => {
					if (
						!nested &&
						[':root', ':host'].includes(selector.toString().trim())
					) {
						selectors.push(scope);
						return;
					}
					for (const descendant of nested ? [false] : [false, true]) {
						const scoped = selector.clone();
						if (descendant)
							scoped.prepend(
								selectorParser.combinator({ value: ' ' })
							);
						if (!nested)
							scoped.prepend(
								selectorParser()
									.astSync(`:where(.${scopeClass})`)
									.first.first.clone()
							);
						const pseudo = scoped.nodes.find(
							(node) =>
								node.type === 'pseudo' &&
								(node.value.startsWith('::') ||
									[':before', ':after'].includes(node.value))
						);
						if (pseudo)
							scoped.insertBefore(pseudo, targetGuard.clone());
						else scoped.append(targetGuard.clone());
						selectors.push(scoped.toString());
					}
				});
			}).processSync(rule.selector);
			rule.selectors = selectors;
		});
		root.walkAtRules(/keyframes$/, (rule) => {
			const oldName = rule.params;
			const newName = `${scopeClass}-${oldName}`;
			rule.params = newName;
			root.walkDecls(/^animation(?:-name)?$/, (decl) => {
				decl.value = decl.value.split(oldName).join(newName);
			});
		});
	},
});
