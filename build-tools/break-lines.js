const { parse } = require('acorn');

/**
 * Break lines of minified code the way Terser did, which SWC does not.
 *
 * A line is broken when it is longer than the limit, and before each note to
 * translators. WordPress.org gives a string the notes on its own line and on
 * the line above, so the blank line keeps the notes of other strings away.
 *
 * A line ends only after a comma or semicolon token, so a break never lands
 * inside a string, a template or a regular expression.
 *
 * @param {string}  code     - minified script.
 * @param {number}  limit    - characters a line may have.
 * @param {boolean} isModule - whether the script is an ES module.
 * @return {string} the same script with line breaks.
 */
module.exports = function breakLines(code, limit, isModule) {
	const isShort = code.split('\n').every((line) => line.length <= limit);

	if (isShort && !/translators:/i.test(code)) {
		return code;
	}

	const lines = [];
	let start = 0;
	let end = 0;

	parse(code, {
		ecmaVersion: 'latest',
		sourceType: isModule ? 'module' : 'script',
		onToken(token) {
			if (token.end - start > limit && end > start) {
				lines.push(code.slice(start, end));
				start = end;
			}
			if (',' === token.type.label || ';' === token.type.label) {
				end = token.end;
			}
		},
		onComment(isBlock, text) {
			if (/translators:/i.test(text) && end > start) {
				lines.push(code.slice(start, end), '');
				start = end;
			}
		},
	});
	lines.push(code.slice(start));

	return lines.join('\n');
};
