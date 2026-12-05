import { JUSTIFIED_PAINT } from './_justified-paint-state';
import { getJustifiedOptions, startJustified } from './layouts';

const list = document.currentScript?.previousElementSibling;

if ('justified' === list?.dataset.vpLayout) {
	list[JUSTIFIED_PAINT] = startJustified(list, getJustifiedOptions(list));
}
