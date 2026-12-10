import { JUSTIFIED_PAINT } from './_justified-paint-state';
import { getJustifiedOptions, startJustified } from './layouts';

const list = document.currentScript?.previousElementSibling;

// A cache plugin can run this late, and a region swap can run it on a list it
// kept. Either way the layout module may have the list already.
if ('justified' === list?.dataset.vpLayout && !(JUSTIFIED_PAINT in list)) {
	list[JUSTIFIED_PAINT] = startJustified(list, getJustifiedOptions(list));
}
