/*
 * The arithmetic of the carousel: numbers in, numbers out, and nothing read
 * from the page. `view.js` measures the slides and moves them.
 */

/**
 * The slide that rests nearest to a scroll position.
 *
 * @param {number[]} targets  Resting places of the slides.
 * @param {number}   position Distance from the start.
 *
 * @return {number} Index of the slide, the earlier of two at the same distance.
 */
export function getNearestSlide(targets, position) {
	let nearest = 0;
	let distance = Number.POSITIVE_INFINITY;

	targets.forEach((target, index) => {
		const offset = Math.abs(target - position);

		if (offset < distance) {
			distance = offset;
			nearest = index;
		}
	});

	return nearest;
}

/**
 * Where a carousel that moves a group at a time comes to rest.
 *
 * @param {number[]} targets Resting places of the slides.
 * @param {number}   group   Slides a press moves.
 * @param {boolean}  repeats Whether the carousel runs on past its last slide.
 *
 * @return {Object} `rests`, whether each slide keeps its snap, and `places`, the
 *                  slides that are places of their own.
 */
export function getSnapPlaces(targets, group, repeats) {
	const last = targets.length - 1;
	const places = [];

	// The last slide keeps its snap whatever the step is. Snapping is
	// mandatory, so a carousel can only come to rest where a slide says it
	// may - and a gallery whose slide count is not a whole number of
	// frames would otherwise be pulled back from its own end. A carousel
	// that repeats has no end to be pulled back from: its places are the
	// group starts alone, and the step after the last of them is the
	// first again.
	const rests = targets.map(
		(target, index) => 0 === index % group || (!repeats && index === last)
	);

	rests.forEach((isRest, index) => {
		// A place is somewhere the carousel comes to rest. Stepping a frame at
		// a time, the last slides all rest where the scroll runs out, and the
		// end of the row is one place however many of them are standing in it.
		// Stepping one slide at a time every slide keeps its own dot, which is
		// what a carousel has always drawn. The scroll of a loop runs out
		// nowhere, so every group start of one is a place of its own.
		const before = places[places.length - 1];

		if (
			isRest &&
			(repeats ||
				1 === group ||
				undefined === before ||
				targets[index] !== targets[before])
		) {
			places.push(index);
		}
	});

	return { rests, places };
}

/**
 * The slide a press steps to.
 *
 * Not simply the next one along. A centred carousel would have to scroll past
 * its own start to bring its first slides to the middle, and past its end for
 * the last ones - so each of those rests where the scroll is clamped to, which
 * is where a carousel sitting at either end already is. Stepping onto one asks
 * it to stay exactly where it is, and since it never moves, every further press
 * asks the same thing again: the arrows do nothing for as long as they are
 * pressed. The slides that rest where this one does are stepped over.
 *
 * @param {number[]} targets   Resting places of the slides.
 * @param {number}   from      Slide the press counts from.
 * @param {number}   direction `1` forwards, `-1` back.
 *
 * @return {number} Slide to rest on, off the end when the carousel has run out
 *                  of places to go that way.
 */
export function getNextSlide(targets, from, direction) {
	let index = from + direction;

	while (
		index >= 0 &&
		index < targets.length &&
		targets[index] === targets[from]
	) {
		index += direction;
	}

	return index;
}

/**
 * How many slides fill the frame.
 *
 * Measured rather than counted: a carousel whose slides are their own width
 * has no count of slides that means a screenful.
 *
 * @param {number[]} targets Resting places of the slides.
 * @param {number}   from    Slide the screen starts at.
 * @param {number}   width   Width of the frame.
 *
 * @return {number} Slides on the screen, at least one.
 */
export function getScreenful(targets, from, width) {
	// The slide a screen further along, measured rather than counted, so that
	// slides of unequal width step by what is actually on screen.
	const origin = targets[Math.max(0, Math.min(targets.length - 1, from))];

	for (let index = from + 1; index < targets.length; index += 1) {
		if (Math.abs(targets[index] - origin) >= width) {
			return index - from;
		}
	}

	return Math.max(1, targets.length - 1 - from);
}

/**
 * The slide a press steps to when an arrow moves a whole frame.
 *
 * Clamped to the ends rather than allowed off them: a carousel of ten slides
 * stepping three at a time reaches the eighth, and asking for the eleventh
 * would be refused - the arrow would die two slides early with a whole screen
 * still to see.
 *
 * @param {number[]} targets   Resting places of the slides.
 * @param {number}   from      Slide the press counts from.
 * @param {number}   direction `1` forwards, `-1` back.
 * @param {number}   group     Slides a press moves.
 *
 * @return {number} Slide to rest on, off the end when there is nowhere to go.
 */
export function getGroupSlide(targets, from, direction, group) {
	const wanted = from + direction * group;

	// Nowhere left to go that way: answered off the end, the way `getNextSlide`
	// answers it, so that a press at the end does nothing rather than jumping.
	if (
		(direction > 0 && from >= targets.length - 1) ||
		(direction < 0 && from <= 0)
	) {
		return wanted;
	}

	const index = Math.max(0, Math.min(targets.length - 1, wanted));

	// The slides that rest where this one does are stepped over, for the same
	// reason a single step steps over them.
	return targets[index] === targets[from]
		? getNextSlide(targets, from, direction)
		: index;
}

/**
 * The resting place of a repeating carousel nearest to a slide, counted
 * round the loop - so a slide just past the last place is nearer to the
 * first place a turn on than to the last one.
 *
 * @param {number[]} places Resting places of the loop, in order.
 * @param {number}   index  Slide, anywhere on the clock.
 * @param {number}   count  Slides in the loop.
 *
 * @return {number} Place, possibly a turn off the clock.
 */
export function getNearestPlace(places, index, count) {
	if (!places.length) {
		return index;
	}

	let nearest = index;
	let distance = Number.POSITIVE_INFINITY;

	places.forEach((place) => {
		[place - count, place, place + count].forEach((candidate) => {
			const offset = Math.abs(candidate - index);

			if (offset < distance) {
				distance = offset;
				nearest = candidate;
			}
		});
	});

	return nearest;
}

/**
 * Which part of a row of dots its window shows.
 *
 * @param {Object}   row
 * @param {number[]} row.centres Middle of each dot, from the start of the row.
 * @param {number}   row.content Width of the whole row.
 * @param {number}   row.width   Width of the window.
 * @param {number}   row.middle  Dot the window is drawn around.
 *
 * @return {Object} `shift`, how far the row is moved, and `ranks`, how far in
 *                  from an end with more dots behind it each dot sits: `0` at
 *                  the edge, `1` beside it, `-1` outside the window.
 */
export function getDotWindow({ centres, content, width, middle }) {
	// Centred, but never pulled away from either end: the first dots sit at the
	// start of the window and the last ones at its end, as they would in a row
	// that was never collapsed.
	const shift = Math.round(
		Math.min(0, Math.max(width - content, width / 2 - centres[middle]))
	);

	// Only an edge with dots behind it shrinks them. At the start of the row
	// the first dot is the first there is, and shrinking it would say there
	// are earlier slides.
	const more = [shift < 0, shift > width - content];

	// Which dots the window shows.
	const shown = [];

	centres.forEach((centre, at) => {
		if (centre + shift >= 0 && centre + shift <= width) {
			shown.push(at);
		}
	});

	// A ladder of two steps: the dot at the edge is the smallest, the one
	// beside it is bigger, and everything nearer the middle is drawn whole -
	// which the dot the window is drawn around always is, since the window is
	// centred on it.
	const ranks = centres.map((centre, at) => {
		const place = shown.indexOf(at);

		if (place < 0) {
			return -1;
		}

		if (at === middle) {
			return Number.POSITIVE_INFINITY;
		}

		return Math.min(
			more[0] ? place : Number.POSITIVE_INFINITY,
			more[1] ? shown.length - 1 - place : Number.POSITIVE_INFINITY
		);
	});

	return { shift, ranks };
}
