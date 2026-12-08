/**
 * The placeholder items in a gallery layout.
 *
 * @param {Object} props        - component props.
 * @param {number} props.count  - number of shapes.
 * @param {Array}  props.styles - repeating tile styles, when present.
 * @return {Element[]} placeholder items.
 */
export default function SkeletonItems({ count, styles = [] }) {
	return Array.from({ length: count }, (_, index) => (
		<li
			key={index}
			className="wp-block-visual-portfolio-item-template__item wp-block-visual-portfolio-item-template__skeleton"
			style={styles.length ? styles[index % styles.length] : undefined}
		/>
	));
}
