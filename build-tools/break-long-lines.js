const { parse } = require('acorn');

/**
 * Break lines of minified code that are longer than the limit.
 *
 * A line ends only after a comma or semicolon token, so a break never lands
 * inside a string, a template or a regular expression.
 *
 * @param {string} code  - minified script.
 * @param {number} limit - characters a line may have.
 * @return {string} the same script with line breaks.
 */
module.exports = function breakLongLines(code, limit) {
	if (code.split('\n').every((line) => line.length <= limit)) {
		return code;
	}

	const lines = [];
	let start = 0;
	let end = 0;

	parse(code, {
		ecmaVersion: 'latest',
		onToken(token) {
			if (token.end - start > limit && end > start) {
				lines.push(code.slice(start, end));
				start = end;
			}
			if (',' === token.type.label || ';' === token.type.label) {
				end = token.end;
			}
		},
	});
	lines.push(code.slice(start));

	return lines.join('\n');
};
