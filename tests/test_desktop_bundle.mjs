import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

function toDataUrl(code) {
  return `data:text/javascript;base64,${Buffer.from(code, 'utf-8').toString('base64')}`;
}

test('desktop/plugin.js loads cleanly and registers route, sidebar nav, side pane, and palette command', async () => {
  const bundlePath = resolve('desktop/plugin.js');
  let source = readFileSync(bundlePath, 'utf-8');

  // Shim the 3 allowed external specifiers so we can import the built ESM bundle in Node
  const sdkShim = toDataUrl(`
    export const ROUTES_AREA = 'routes';
    export const SIDEBAR_NAV_AREA = 'sidebar.nav';
    export const PALETTE_AREA = 'palette';
    export const host = { navigate: () => {}, notify: () => {}, request: async () => ({}) };
    export function atom(v) {
      let cur = v;
      const subs = new Set();
      return {
        get: () => cur,
        set: (n) => { cur = n; subs.forEach(fn => fn(n)); },
        subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
      };
    }
    export function useValue(a) { return a.get(); }
  `);
  const reactShim = toDataUrl(`
    export default {};
    export const Fragment = Symbol('Fragment');
    export function createElement() { return null; }
    export function createRef() { return { current: null }; }
    export class Component { constructor(p) { this.props = p; } }
    export class PureComponent extends Component {}
    export function useState(v) { return [typeof v === 'function' ? v() : v, () => {}]; }
    export function useEffect() {}
    export function useLayoutEffect() {}
    export function useImperativeHandle() {}
    export function useDebugValue() {}
    export function useDeferredValue(v) { return v; }
    export function useTransition() { return [false, fn => fn()]; }
    export function useSyncExternalStore(_s, get) { return get(); }
    export function useId() { return 'id'; }
    export function useMemo(fn) { return fn(); }
    export function useCallback(fn) { return fn; }
    export function useReducer(r, i) { return [i, () => {}]; }
    export function useRef(v) { return { current: v }; }
    export function useContext() { return null; }
    export function createContext(v) { return { Provider: null, _currentValue: v }; }
    export function forwardRef(fn) { return fn; }
    export function memo(c) { return c; }
    export function cloneElement(el) { return el; }
    export function isValidElement() { return true; }
    export function startTransition(fn) { fn(); }
    export const Children = { map: (c, f) => c, toArray: c => (Array.isArray(c) ? c : [c]) };
    export const version = '19.0.0';
  `);
  const jsxShim = toDataUrl(`
    export const Fragment = Symbol('Fragment');
    export function jsx(type, props) { return { type, props }; }
    export function jsxs(type, props) { return { type, props }; }
  `);

  source = source
    .replaceAll('"@hermes/plugin-sdk"', JSON.stringify(sdkShim))
    .replaceAll("'@hermes/plugin-sdk'", JSON.stringify(sdkShim))
    .replaceAll('"react/jsx-runtime"', JSON.stringify(jsxShim))
    .replaceAll("'react/jsx-runtime'", JSON.stringify(jsxShim))
    .replaceAll('"react"', JSON.stringify(reactShim))
    .replaceAll("'react'", JSON.stringify(reactShim));

  const mod = await import(toDataUrl(source));
  assert.equal(mod.default.id, 'mercury-notes');

  const registered = [];
  let disposedCount = 0;
  const mockCtx = {
    host: { navigate: () => {}, notify: () => {}, request: async () => ({}) },
    rest: async () => ({ items: [] }),
    register(entry) {
      registered.push(entry);
      return () => {
        disposedCount++;
      };
    },
  };

  const cleanup = mod.default.register(mockCtx);
  assert.equal(registered.length, 4);
  assert.ok(registered.some(r => r.area === 'routes' && r.data?.path === '/mercury-notes'));
  assert.ok(registered.some(r => r.area === 'sidebar.nav' && r.data?.path === '/mercury-notes'));
  assert.ok(registered.some(r => r.area === 'panes' && r.data?.placement === 'right'));
  assert.ok(registered.some(r => r.area === 'palette'));

  // Palette callback should be safe in headless Node (guarded typeof document)
  const palette = registered.find(r => r.area === 'palette');
  palette.data.run();

  cleanup();
  assert.equal(disposedCount, 4);
});
