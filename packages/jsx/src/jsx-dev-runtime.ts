import { createElement, Fragment, type Component, type MortarElement } from "./index.js";

export { Fragment };
export type { JSX } from "./index.js";

interface DevSource {
  fileName?: string;
  lineNumber?: number;
  columnNumber?: number;
}

/** The development transform passes `source`, which becomes the element's `loc` for diagnostics and source maps. */
export function jsxDEV<P>(type: Component<P>, props: P, key?: string | number, _isStatic?: boolean, source?: DevSource): MortarElement<P> {
  const loc = source?.fileName ? { file: source.fileName, line: source.lineNumber ?? 0, column: source.columnNumber ?? 0 } : undefined;
  return createElement(type, props, key ?? null, loc);
}
