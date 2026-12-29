// A very small renderer for click tests without a DOM (the project has no jsdom and takes no new dependency).
// The test file replaces the hooks in "react" with `hooks` (vi.mock), and `mount` expands the element tree.
// Host elements with a ref get a fake node, so that focus moves can be seen.
import type { FunctionComponent } from "react";

type Cell = { value?: unknown; deps?: unknown[]; cleanup?: unknown };
type Instance = { cells: Cell[]; index: number; path: string };
export type Node = { type: unknown; props: Record<string, any>; children: (Node | string)[]; dom?: FakeDom };
export type FakeDom = { focused: number; focus: () => void };

let current: Instance | null = null;
let effects: (() => void)[] = [];
let dirty = false;

const cell = (): Cell => (current!.cells[current!.index++] ??= {});

export const hooks = {
  useState(initial: unknown) {
    const c = cell();
    if (!("value" in c)) c.value = typeof initial === "function" ? (initial as () => unknown)() : initial;
    const set = (next: unknown) => {
      const value = typeof next === "function" ? (next as (v: unknown) => unknown)(c.value) : next;
      if (Object.is(value, c.value)) return;
      c.value = value;
      dirty = true;
    };
    return [c.value, set];
  },
  useRef(initial: unknown) {
    const c = cell();
    if (!("value" in c)) c.value = { current: initial };
    return c.value;
  },
  useId() {
    return `id-${current!.path}-${current!.index++}`;
  },
  useEffect(fn: () => unknown, deps?: unknown[]) {
    const c = cell();
    if (c.deps && deps && deps.length === c.deps.length && deps.every((d, i) => Object.is(d, c.deps![i]))) return;
    c.deps = deps;
    effects.push(() => {
      if (typeof c.cleanup === "function") c.cleanup();
      c.cleanup = fn();
    });
  },
};

export function mount(component: FunctionComponent<any>, props: Record<string, unknown> = {}) {
  const instances = new Map<string, Instance>();
  const doms = new Map<string, FakeDom>();
  let seen = new Set<string>();
  let tree: (Node | string)[] = [];

  function expand(element: any, path: string): (Node | string)[] {
    if (element === null || element === undefined || typeof element === "boolean") return [];
    if (Array.isArray(element)) return element.flatMap((e, i) => expand(e, `${path}.${e?.key ?? i}`));
    if (typeof element !== "object") return [String(element)];
    const { type, props } = element;
    if (typeof type === "function") {
      const key = `${path}/${type.name}`;
      seen.add(key);
      let instance = instances.get(key);
      if (!instance) instances.set(key, (instance = { cells: [], index: 0, path: key }));
      instance.index = 0;
      const outer = current;
      current = instance;
      const out = type(props);
      current = outer;
      return expand(out, key);
    }
    if (typeof type === "symbol") return expand(props.children, path); // fragment
    const key = `${path}/${typeof type === "string" ? type : "x"}`;
    const node: Node = { type, props: props ?? {}, children: [] };
    if (typeof type === "string" && props.ref) {
      let dom = doms.get(key);
      if (!dom) {
        const d: FakeDom = { focused: 0, focus: () => void d.focused++ };
        doms.set(key, (dom = d));
      }
      node.dom = dom;
      props.ref.current = dom;
    }
    if (typeof type === "string") node.children = expand(props.children, key);
    return [node];
  }

  function render() {
    for (let round = 0; ; round++) {
      if (round > 25) throw new Error("render loop");
      dirty = false;
      effects = [];
      seen = new Set();
      tree = expand({ type: component, props }, "root");
      for (const [key, instance] of instances) {
        if (seen.has(key)) continue;
        instance.cells.forEach((c) => typeof c.cleanup === "function" && c.cleanup()); // useId leaves holes
        instances.delete(key);
      }
      for (const run of effects) run();
      if (!dirty) return;
    }
  }

  const textOf = (n: Node | string): string => (typeof n === "string" ? n : n.children.map(textOf).join(""));
  function all(test: (n: Node) => boolean, nodes = tree): Node[] {
    return nodes.flatMap((n) => (typeof n === "string" ? [] : [...(test(n) ? [n] : []), ...all(test, n.children)]));
  }
  function one(test: (n: Node) => boolean, what: string): Node {
    const found = all(test);
    if (found.length !== 1) throw new Error(`${found.length} element för ${what}: ${tree.map(textOf).join("|")}`);
    return found[0];
  }
  const button = (name: string) => one((n) => n.type === "button" && textOf(n).trim() === name, `knappen "${name}"`);

  render();
  return {
    render,
    all,
    one,
    textOf,
    button,
    text: () => tree.map(textOf).join(" "),
    has: (name: string) => all((n) => n.type === "button" && textOf(n).trim() === name).length > 0,
    click(name: string) {
      const b = button(name);
      if (b.props.disabled) throw new Error(`"${name}" är avstängd`);
      b.props.onClick?.();
      render();
    },
    fire(node: Node, handler: string, event: unknown) {
      node.props[handler](event);
      render();
    },
  };
}
