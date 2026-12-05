// Tiny hash router helpers. Routes look like  #/deck/abc  or  #/add?deck=abc

let renderer = () => {};
let replacing = false;
const stack = [];

export const setRenderer = (fn) => { renderer = fn; };
export const currentPath = () => location.hash.replace(/^#\/?/, '');

export function go(path, { replace = false } = {}) {
  const target = '#/' + path;
  if (location.hash === target || (!path && !currentPath())) return renderer();
  if (replace) {
    replacing = true;
    location.replace(target);
  } else {
    location.hash = target;
  }
}

/** Go back in history when we got here from inside the app, else to `fallback`. */
export function back(fallback = '') {
  if (stack.length > 1) history.back();
  else go(fallback, { replace: true });
}

/** Re-render the current route in place (no entrance animation). */
export const refresh = () => renderer({ still: true });

/** Called on every route change to keep our own idea of the history depth. */
export function track() {
  const p = currentPath();
  const n = stack.length;
  if (replacing) {
    stack[Math.max(0, n - 1)] = p;
    replacing = false;
  } else if (n > 1 && stack[n - 2] === p) {
    stack.pop();
  } else if (stack[n - 1] !== p) {
    stack.push(p);
  }
}
