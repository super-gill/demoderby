import type { Store } from './events/event';

/**
 * The one place anything is kept between visits: careers, settings, bests. In a browser that is localStorage. Packaged as an
 * app it would be files, and this is the only thing that would have to know.
 */
export const store: Store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* nowhere to keep it */ } },
};
/** something kept as JSON, or what to have in its place */
export function read<T>(k: string, or: T): T { try { return JSON.parse(store.get(k) || 'null') ?? or; } catch { return or; } }
