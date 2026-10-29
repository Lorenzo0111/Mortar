/**
 * The Mortar JSX runtime: a tiny, React-like element model with no hooks or state.
 * Builds are pure functions of their source, so components are pure functions of their props.
 */

export const ELEMENT = Symbol.for("mortar.element");
export const CONTEXT_PROVIDER = Symbol.for("mortar.context.provider");

export interface SourceLocation {
  file: string;
  line: number;
  column: number;
}

/** A function component: a pure function from props to elements. */
export type Component<P = any> = ((props: P) => MortarNode) & { displayName?: string };

export interface MortarElement<P = unknown> {
  readonly $$typeof: typeof ELEMENT;
  readonly type: Component<P>;
  readonly props: P;
  readonly key: string | number | null;
  /** Where the element was written, when the dev JSX transform is used. */
  readonly loc?: SourceLocation;
}

export type MortarNode = MortarElement<any> | readonly MortarNode[] | null | undefined | boolean;

export type PropsWithChildren<P = unknown> = P & { children?: MortarNode };

export function isElement(value: unknown): value is MortarElement<any> {
  return typeof value === "object" && value !== null && (value as { $$typeof?: unknown }).$$typeof === ELEMENT;
}

export function createElement<P>(type: Component<P>, props: P, key: string | number | null = null, loc?: SourceLocation): MortarElement<P> {
  if (typeof type !== "function") {
    const where = loc ? ` at ${loc.file}:${loc.line}:${loc.column}` : "";
    throw new TypeError(`Invalid element type ${JSON.stringify(type)}${where}: Mortar has no intrinsic elements; use a component such as <Box>.`);
  }
  return Object.freeze({ $$typeof: ELEMENT, type, props: Object.freeze(props) as P, key, loc });
}

/** Renders its children unchanged. */
export function Fragment(props: { children?: MortarNode }): MortarNode {
  return props.children;
}

/** Flattens children into a list of elements, dropping null, undefined and booleans. */
export function toChildArray(children: MortarNode): MortarElement<any>[] {
  const out: MortarElement<any>[] = [];
  const walk = (n: MortarNode) => {
    if (n === null || n === undefined || typeof n === "boolean") return;
    if (Array.isArray(n)) for (const c of n as MortarNode[]) walk(c);
    else if (isElement(n)) out.push(n);
    else throw new TypeError(`Invalid child ${JSON.stringify(n)}: only elements can be children (text is not supported).`);
  };
  walk(children);
  return out;
}

export interface Context<T> {
  readonly id: symbol;
  readonly defaultValue: T;
  readonly displayName: string;
  readonly Provider: Component<{ value: T; children?: MortarNode }>;
  readonly Consumer: Component<{ children: (value: T) => MortarNode }>;
}

type ContextReader = <T>(ctx: Context<T>) => T;

// Kept on globalThis so every copy of this package sees the compiler's reader.
const READER = Symbol.for("mortar.context.reader");
const slot = globalThis as unknown as Record<symbol, ContextReader | undefined>;

/**
 * Installs the function `useContext` reads from. The compiler sets it while it evaluates a component,
 * so context lookups are synchronous and pure.
 */
export function setContextReader(fn: ContextReader | undefined): ContextReader | undefined {
  const prev = slot[READER];
  slot[READER] = fn;
  return prev;
}

/**
 * Creates a context. Pass `options.key` to share it across copies of a package (e.g. two installed
 * versions of @mortar-build/core): contexts with the same key are the same context.
 */
export function createContext<T>(defaultValue: T, displayName = "Context", options: { key?: string } = {}): Context<T> {
  const ctx = { id: options.key ? Symbol.for(options.key) : Symbol(displayName), defaultValue, displayName } as { -readonly [K in keyof Context<T>]: Context<T>[K] };
  const Provider = ((props: { value: T; children?: MortarNode }) => props.children) as Component<{ value: T; children?: MortarNode }>;
  Provider.displayName = `${displayName}.Provider`;
  (Provider as unknown as Record<symbol, unknown>)[CONTEXT_PROVIDER] = ctx;
  const Consumer = ((props: { children: (value: T) => MortarNode }) => props.children(useContext(ctx))) as Component<{ children: (value: T) => MortarNode }>;
  Consumer.displayName = `${displayName}.Consumer`;
  ctx.Provider = Provider;
  ctx.Consumer = Consumer;
  return ctx;
}

/** Reads the nearest provided value of a context (or its default). Only valid while a build is being compiled. */
export function useContext<T>(ctx: Context<T>): T {
  const reader = slot[READER];
  return reader ? reader(ctx) : ctx.defaultValue;
}

export function providedContext(type: unknown): Context<unknown> | undefined {
  return typeof type === "function" ? ((type as unknown as Record<symbol, unknown>)[CONTEXT_PROVIDER] as Context<unknown> | undefined) : undefined;
}

export function componentName(type: Component): string {
  return type.displayName ?? (type.name || "Anonymous");
}

export declare namespace JSX {
  type Element = MortarElement<any>;
  type ElementType = Component<any>;
  interface ElementChildrenAttribute {
    children: {};
  }
  interface IntrinsicAttributes {
    key?: string | number;
  }
  interface IntrinsicElements {}
}
