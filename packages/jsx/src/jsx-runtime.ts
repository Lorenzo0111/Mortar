import { createElement, Fragment, type Component, type MortarElement } from "./index.js";

export { Fragment };
export type { JSX } from "./index.js";

export function jsx<P>(type: Component<P>, props: P, key?: string | number): MortarElement<P> {
  return createElement(type, props, key ?? null);
}

export const jsxs = jsx;
