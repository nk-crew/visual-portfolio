import { createContext } from '@wordpress/element';

/**
 * How the preview of a gallery tells the gallery around it how loading went:
 * a callback that takes `{ error, isLoading }` of `useLoopItems()`.
 */
export const PreviewReportContext = createContext(null);
