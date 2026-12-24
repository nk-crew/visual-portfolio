import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
	getDotWindow,
	getGroupSlide,
	getNearestPlace,
	getNearestSlide,
	getNextSlide,
	getScreenful,
	getSnapPlaces,
} from '../../gutenberg/blocks/item-template/_carousel-geometry.js';

// Seven slides of 200px in a frame of 500px: the scroll runs out at 900px, so
// the last two slides rest in the same place.
const ROW = [0, 200, 400, 600, 800, 900, 900];

test('a position belongs to the slide nearest to it', () => {
	assert.equal(getNearestSlide(ROW, 0), 0);
	assert.equal(getNearestSlide(ROW, 290), 1);
	assert.equal(getNearestSlide(ROW, 310), 2);
	// Half way between two slides, and at an end two slides share.
	assert.equal(getNearestSlide(ROW, 300), 1);
	assert.equal(getNearestSlide(ROW, 900), 5);
});

test('a step passes over the slides that rest in the same place', () => {
	assert.equal(getNextSlide(ROW, 0, 1), 1);
	assert.equal(getNextSlide(ROW, 6, -1), 4);
	// Off the end: there is nowhere left to go.
	assert.equal(getNextSlide(ROW, 5, 1), 7);
	assert.equal(getNextSlide(ROW, 0, -1), -1);
});

test('a step of a group stops at the ends', () => {
	assert.equal(getGroupSlide(ROW, 0, 1, 3), 3);
	assert.equal(getGroupSlide(ROW, 4, 1, 3), 6);
	assert.equal(getGroupSlide(ROW, 2, -1, 3), 0);
	// At an end the answer is off it, so a press does nothing.
	assert.equal(getGroupSlide(ROW, 6, 1, 3), 9);
	assert.equal(getGroupSlide(ROW, 0, -1, 3), -3);
	// Centred, the first four slides all rest at the start of the scroll, so a
	// step of two that lands among them would not move.
	assert.equal(getGroupSlide([0, 0, 0, 0, 110, 220], 0, 1, 2), 4);
});

test('a screenful is measured by the width of the slides', () => {
	assert.equal(getScreenful(ROW, 0, 500), 3);
	assert.equal(getScreenful([0, 450, 500, 1200], 0, 500), 2);
	// Less than a screen is left.
	assert.equal(getScreenful(ROW, 4, 500), 2);
	assert.equal(getScreenful(ROW, 6, 500), 1);
	// A hidden carousel measures zero everywhere.
	assert.equal(getScreenful([0, 0, 0, 0], 0, 0), 1);
});

test('one slide at a time, every slide is a place', () => {
	const { rests, places } = getSnapPlaces(ROW, 1, false);

	assert.ok(rests.every(Boolean));
	assert.deepEqual(places, [0, 1, 2, 3, 4, 5, 6]);
});

test('by groups, the end of the row is one place', () => {
	// Slides 0, 2, 4 and 6 start a group. The last one keeps its snap anyway.
	assert.deepEqual(getSnapPlaces(ROW, 2, false).places, [0, 2, 4, 6]);

	// Slide 5 starts a group and rests where the last slide does.
	const { rests, places } = getSnapPlaces(ROW, 5, false);

	assert.deepEqual(rests, [true, false, false, false, false, true, true]);
	assert.deepEqual(places, [0, 5]);
});

test('a repeating row rests on the starts of its groups alone', () => {
	const loop = [0, 200, 400, 600, 800, 1000, 1200, 1400];

	assert.deepEqual(getSnapPlaces(loop, 3, true).places, [0, 3, 6]);
	assert.deepEqual(getSnapPlaces(loop, 3, false).places, [0, 3, 6, 7]);
});

test('the nearest place of a loop can lie across its seam', () => {
	assert.equal(getNearestPlace([0, 3, 6], 4, 8), 3);
	// The last slide is one step from the first place of the next turn.
	assert.equal(getNearestPlace([0, 3], 7, 8), 8);
	assert.equal(getNearestPlace([3, 6], 0, 8), -2);
	assert.equal(getNearestPlace([], 4, 8), 4);
});

test('a window over a row of dots shrinks only the ends with more dots', () => {
	const row = {
		centres: Array.from({ length: 10 }, (_, index) => index * 20 + 10),
		content: 200,
		width: 100,
	};
	const whole = Number.POSITIVE_INFINITY;

	assert.deepEqual(getDotWindow({ ...row, middle: 0 }), {
		shift: 0,
		ranks: [whole, 3, 2, 1, 0, -1, -1, -1, -1, -1],
	});
	assert.deepEqual(getDotWindow({ ...row, middle: 5 }), {
		shift: -60,
		ranks: [-1, -1, -1, 0, 1, whole, 1, 0, -1, -1],
	});
	assert.deepEqual(getDotWindow({ ...row, middle: 9 }), {
		shift: -100,
		ranks: [-1, -1, -1, -1, -1, 0, 1, 2, 3, whole],
	});
});
