import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { setDiagnostics } from "@codemirror/lint";
import { EditorState, RangeSetBuilder } from "@codemirror/state";
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};

const colors = syntaxHighlighting(HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.definitionKeyword], color: "#c9a4ff" },
  { tag: [t.string, t.special(t.string)], color: "#ffc069" },
  { tag: t.comment, color: "#a596bd", fontStyle: "italic" },
  { tag: [t.tagName, t.typeName, t.className], color: "#7fd8c4" },
  { tag: [t.attributeName, t.propertyName], color: "#a9d0ff" },
  { tag: [t.number, t.bool, t.null], color: "#ffc069" },
  { tag: [t.punctuation, t.bracket, t.angleBracket, t.operator], color: "#bfb2d4" },
]));
const theme = EditorView.theme({
  "&": { backgroundColor: "transparent", color: "#fff" },
  ".cm-content": { padding: "8px 0 40px", caretColor: "#ffc069" },
  ".cm-line": { padding: "0 20px" },
  ".cm-cursor": { borderLeftColor: "#ffc069", borderLeftWidth: "2px" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "#533a7b !important" },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: "#533a7b" },
  ".cm-tooltip": { backgroundColor: "#fff", color: "#24143b", border: "0" },
  ".cm-tooltip-autocomplete > ul > li": { padding: "4px 8px !important" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "#ffe5bd !important", color: "#24143b !important" },
  ".cm-diagnostic": { fontFamily: "inherit", padding: "8px 12px" },
}, { dark: true });

export async function createDesk({ base, tiles, ask, info, edits, title }) {
  const response = await fetch(`${base}catalog.json`);
  if (!response.ok) throw new Error(`catalog.json: ${response.status}`);
  const catalog = await response.json();
  const blockTile = new Map(catalog.blocks);
  const familyTile = new Map(catalog.families);

  const pictures = new Map();
  /** A block's texture as an image for lists and swatches. */
  const picture = (tile) => {
    if (!pictures.has(tile)) {
      const c = Object.assign(document.createElement("canvas"), { width: 16, height: 16 });
      c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(tiles.slice(tile * 1024, (tile + 1) * 1024)), 16, 16), 0, 0);
      pictures.set(tile, c.toDataURL());
    }
    return pictures.get(tile);
  };
  const swatch = (tile) => {
    const e = el("span", { className: "swatch" });
    e.setAttribute("aria-hidden", "true");
    e.style.backgroundImage = `url(${picture(tile)})`;
    return e;
  };
  class Swatch extends WidgetType {
    constructor(tile) {
      super();
      this.tile = tile;
    }
    eq(o) {
      return o.tile === this.tile;
    }
    toDOM() {
      return swatch(this.tile);
    }
    ignoreEvent() {
      return false;
    }
  }

  // ---- What can be clicked: numbers, blocks, and props with a few fixed choices ----
  /** Describes the value at a syntax node, or returns null when it isn't one to click. */
  function valueAt(state, node) {
    const text = state.sliceDoc(node.from, node.to);
    if (node.name === "Number") {
      const minus = node.parent?.name === "UnaryExpression" && node.parent.from === node.from - 1;
      return { kind: "number", from: minus ? node.from - 1 : node.from, to: node.to, value: Number(minus ? `-${text}` : text), text };
    }
    // pattern({ cobblestone: 3 }) names blocks too; a theme's { glass: "…" } only looks like one.
    if (node.name === "PropertyDefinition" && blockTile.has(text) && /^\s*:\s*[\d.]/.test(state.sliceDoc(node.to, node.to + 12))) return { kind: "block", from: node.from, to: node.to, value: text, tile: blockTile.get(text) };
    if (node.name !== "String" && node.name !== "JSXAttributeValue") return null;
    if (!/^["'].*["']$/.test(text) || node.parent?.name === "ImportDeclaration") return null;
    const word = text.slice(1, -1);
    const range = { from: node.from + 1, to: node.to - 1, value: word };
    let attribute = node.node ?? node;
    while (attribute && attribute.name !== "JSXAttribute" && attribute.name !== "JSXElement") attribute = attribute.parent;
    if (attribute?.name === "JSXAttribute") {
      const prop = state.sliceDoc(attribute.firstChild.from, attribute.firstChild.to);
      const tag = /^<\s*([\w.]+)/.exec(state.sliceDoc(attribute.parent.from, attribute.parent.from + 60))?.[1];
      const words = catalog.choices[`${tag}.${prop}`];
      if (words) return { kind: "choice", ...range, words };
    }
    const id = word.replace(/^minecraft:/, "").replace(/\[.*$/, "");
    if (blockTile.has(id)) return { kind: "block", ...range, to: range.from + word.replace(/\[.*$/, "").length, tile: blockTile.get(id), value: id };
    if (familyTile.has(id)) return { kind: "family", ...range, tile: familyTile.get(id), value: id };
    return null;
  }
  const chips = ViewPlugin.fromClass(class {
    constructor(view) {
      this.decorations = this.find(view);
    }
    update(u) {
      if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = this.find(u.view);
    }
    find(view) {
      const b = new RangeSetBuilder();
      for (const { from, to } of view.visibleRanges) syntaxTree(view.state).iterate({
        from, to,
        enter: (ref) => {
          const v = valueAt(view.state, ref.node);
          if (!v || v.from >= v.to) return;
          if (v.tile !== undefined) b.add(v.from, v.from, Decoration.widget({ widget: new Swatch(v.tile), side: -1 }));
          b.add(v.from, v.to, Decoration.mark({ class: "chip" }));
          return false;
        },
      });
      return b.finish();
    }
  }, { decorations: (p) => p.decorations });

  // ---- The little panel that opens on a value ----
  let pop = null;
  const shut = () => {
    pop?.remove();
    pop = null;
  };
  function openValue(view, v, rect) {
    shut();
    let { from, to } = v;
    const put = (text) => {
      view.dispatch({ changes: { from, to, insert: text }, userEvent: "input" });
      to = from + text.length;
    };
    pop = el("div", { className: "pop" });
    pop.setAttribute("role", "dialog");
    if (v.kind === "number") {
      pop.setAttribute("aria-label", "Change the number");
      const step = Number.isInteger(v.value) ? 1 : 0.1;
      const room = step === 1 ? Math.max(8, Math.abs(v.value)) : 3;
      const tidy = (n) => String(Math.round(n * 100) / 100);
      const slider = el("input", { type: "range", step, min: v.value < 0 ? tidy(v.value - room) : Math.max(0, v.value - room), max: tidy(v.value + room), value: v.value, ariaLabel: "Value" });
      // Type a number straight away, or use the slider.
      const shown = el("input", { type: "text", inputMode: "decimal", className: "number", value: tidy(v.value), ariaLabel: "Number" });
      const set = (n) => {
        put(tidy(n));
        shown.value = tidy(n);
        slider.value = n;
      };
      let now = v.value;
      shown.addEventListener("input", () => {
        const text = shown.value.trim();
        if (!/^-?(\d+\.?\d*|\.\d+)$/.test(text)) return;
        now = Number(text);
        put(String(now));
        slider.value = now;
      });
      slider.addEventListener("input", () => set((now = Number(slider.value))));
      const nudge = (by, label, sign) => {
        const b = el("button", { type: "button", textContent: sign, ariaLabel: label });
        b.addEventListener("click", () => set((now = Math.round((now + by) * 100) / 100)));
        return b;
      };
      pop.append(el("div", { className: "step" }, nudge(-step, "Less", "−"), slider, shown, nudge(step, "More", "+")));
    } else {
      // oak_log[axis=z]: another log keeps the [axis=z], but most blocks have no axis and would be refused.
      const state = v.kind === "block" ? /^\[[^\]]*\]/.exec(view.state.sliceDoc(to, to + 200))?.[0] ?? "" : "";
      const kind = (id) => id.split("_").at(-1);
      to += state.length;
      pop.setAttribute("aria-label", "Choose a value");
      const all = v.kind === "choice" ? v.words.map((w) => [w]) : v.kind === "block" ? catalog.blocks : catalog.families;
      const list = el("ul");
      const fill = (query = "") => {
        const words = query.toLowerCase().split(/[\s_]+/).filter(Boolean);
        const found = all.filter(([id]) => words.every((w) => id.includes(w)));
        // Without a search, start with relatives of the current block.
        if (!words.length && v.kind === "block") {
          const kin = v.value.split("_").at(-1);
          found.sort((a, b) => (b[0] === v.value) - (a[0] === v.value) || b[0].endsWith(kin) - a[0].endsWith(kin));
        }
        list.replaceChildren(...found.slice(0, 80).map(([id, tile]) => {
          const b = el("button", { type: "button" }, ...(tile === undefined ? [] : [swatch(tile)]), id.replaceAll("_", " "));
          if (id === v.value) b.setAttribute("aria-current", "true");
          b.addEventListener("click", () => {
            put(kind(id) === kind(v.value) ? id + state : id);
            for (const o of list.querySelectorAll("[aria-current]")) o.removeAttribute("aria-current");
            b.setAttribute("aria-current", "true");
          });
          return el("li", {}, b);
        }));
        if (!found.length) list.append(el("li", { textContent: `No match for “${query}”. Try one word, such as stone or oak.` }));
      };
      if (all.length > 12) {
        const search = el("input", { type: "search", placeholder: v.kind === "block" ? "Search all blocks" : "Search materials", ariaLabel: "Search" });
        search.addEventListener("input", () => fill(search.value));
        search.addEventListener("keydown", (ev) => {
          if (ev.key !== "Enter") return;
          ev.preventDefault();
          list.querySelector("button")?.click();
        });
        pop.append(search);
      }
      fill();
      pop.append(list);
    }
    document.body.append(pop);
    const { width, height } = pop.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - width - 8))}px`;
    pop.style.top = `${rect.bottom + 8 + height > innerHeight ? Math.max(8, rect.top - height - 8) : rect.bottom + 8}px`;
    if (matchMedia("(hover: hover)").matches) {
      const first = pop.querySelector(".number") ?? pop.querySelector("input, button");
      first.focus();
      first.select?.();
    }
  }
  document.addEventListener("pointerdown", (ev) => pop && !pop.contains(ev.target) && shut(), true);
  document.addEventListener("keydown", (ev) => {
    if (!pop || !(ev.key === "Escape" || (ev.key === "Enter" && ev.target.matches?.(".number")))) return;
    ev.preventDefault();
    ev.stopPropagation();
    shut();
    view.focus();
  }, true);
  const click = (ev, view) => {
    const chip = ev.target.closest?.(".chip, .swatch");
    if (!chip || ev.button) return false;
    const pos = view.posAtDOM(chip.classList.contains("swatch") ? chip.nextSibling ?? chip : chip);
    let v = null;
    for (const side of [1, -1]) for (let n = syntaxTree(view.state).resolveInner(pos, side); n && !v; n = n.parent) v = valueAt(view.state, n);
    // A minus sign belongs to the number after it.
    if (!v) v = valueAt(view.state, syntaxTree(view.state).resolveInner(pos + 1, 1));
    if (!v) return false;
    ev.preventDefault();
    openValue(view, v, chip.getBoundingClientRect());
    return true;
  };

  /** Block names inside quotes, component names after "<". */
  const complete = (context) => {
    const node = syntaxTree(context.state).resolveInner(context.pos, -1);
    if (node.name === "String" || node.name === "JSXAttributeValue") {
      const word = context.matchBefore(/[\w]*/);
      if (!word || (word.from === word.to && !context.explicit)) return null;
      return { from: word.from, options: [...catalog.families.map(([label]) => ({ label, detail: "family" })), ...catalog.blocks.map(([label]) => ({ label }))], validFor: /^\w*$/ };
    }
    const tag = context.matchBefore(/<[A-Z]\w*/);
    return tag ? { from: tag.from + 1, options: catalog.components.map(([label, summary]) => ({ label, info: summary, type: "class" })), validFor: /^\w*$/ } : null;
  };

  let name = null;
  let loading = false;
  const extensions = [
    history(), EditorView.lineWrapping, indentOnInput(), bracketMatching(), closeBrackets(), autocompletion({ override: [complete], icons: false }), javascript({ jsx: true, typescript: true }),
    colors, theme, chips, EditorState.tabSize.of(2), EditorView.contentAttributes.of({ "aria-label": "Build source", spellcheck: "false", autocapitalize: "off", autocorrect: "off" }),
    keymap.of([...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
    EditorView.domEventHandlers({ mousedown: click, scroll: shut }),
    EditorView.updateListener.of((u) => u.docChanged && !loading && changed()),
  ];
  const view = new EditorView({ parent: $("code"), state: EditorState.create({ extensions }) });
  ask("warm", {}, 60000).catch(() => {});

  // ---- Compiling ----
  let timer = 0;
  let good = true;
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(run, 180);
  }
  async function run() {
    const [target, source] = [name, view.state.doc.toString()];
    $("reset").disabled = source === info[target].source;
    try {
      const r = await ask("edit", { name: target, source });
      if (!r || target !== name) return;
      if (r.ok) edits[target] = source;
      report(r);
    } catch (e) {
      if (target === name) report({ ok: false, diagnostics: [{ severity: "error", message: e.message }] });
    }
  }
  /** Turns a compiler's fix into an edit when it names a replacement for a word on that line. */
  function repair(d) {
    if (!d.fix || !d.loc) return null;
    const wrong = /["“]([\w:]+)["”]/.exec(d.message)?.[1];
    const right = /^(?:\w+=)?["']?([a-z][\w:]*)["']?$/.exec(d.fix)?.[1];
    if (!wrong || !right || wrong === right) return null;
    const doc = view.state.doc;
    // The component starts at that line; its prop can be a few lines further down.
    for (let n = d.loc.line; n <= Math.min(doc.lines, d.loc.line + 14); n++) {
      const line = doc.line(n);
      const at = new RegExp(`(["'])${wrong}(?=["'\\[])`).exec(line.text);
      if (at) return { from: line.from + at.index + 1, to: line.from + at.index + 1 + wrong.length, right };
    }
    return null;
  }
  function report({ ok, diagnostics, stats, tall, same }) {
    good = ok;
    $("download").disabled = !ok;
    const doc = view.state.doc;
    const lines = [];
    const marks = [];
    for (const d of diagnostics.slice(0, 6)) {
      const fix = repair(d);
      const p = el("p", { className: d.severity });
      const hint = d.fix && !fix && !d.message.includes(d.fix) ? ` ${d.fix[0].toUpperCase()}${d.fix.slice(1)}.` : "";
      p.textContent = `${d.loc ? `Line ${d.loc.line}: ` : ""}${d.message}${/[.?!]$/.test(d.message) ? "" : "."}${hint}`;
      if (fix) {
        const b = el("button", { type: "button", textContent: `Change it to ${fix.right}` });
        b.addEventListener("click", () => {
          view.dispatch({ changes: { from: fix.from, to: fix.to, insert: fix.right } });
          view.focus();
        });
        p.append(el("br"), b);
      }
      lines.push(p);
      if (d.loc?.line >= 1 && d.loc.line <= doc.lines && d.severity !== "info") {
        const line = doc.line(d.loc.line);
        const from = fix?.from ?? Math.min(line.to, line.from + Math.max(0, (d.loc.column ?? 1) - 1));
        marks.push({ from, to: fix?.to ?? line.to, severity: d.severity, message: d.message });
      }
    }
    if (diagnostics.length > 6) lines.push(el("p", { textContent: `And ${diagnostics.length - 6} more.` }));
    if (ok && stats) {
      const [w, h, l] = stats.size;
      lines.unshift(el("p", { textContent: `${stats.blocks.toLocaleString("en")} blocks, ${w} wide, ${h} tall, ${l} deep, for Minecraft ${catalog.mc}` }));
      if (same) lines.push(el("p", { textContent: "This change moves no blocks: another part covers it, or it was already the default." }));
      if (tall) lines.push(el("p", { textContent: "Too tall for the island to show completely. The download has all of it." }));
    } else if (!ok) lines.push(el("p", { textContent: "The island keeps your last working version." }));
    $("report").replaceChildren(...lines);
    view.dispatch(setDiagnostics(view.state, marks));
  }

  const flash = (button, text) => {
    const label = button.dataset.label ?? (button.dataset.label = button.textContent);
    button.textContent = text;
    setTimeout(() => (button.textContent = label), 1800);
  };
  $("copy").addEventListener("click", async (ev) => {
    const button = ev.currentTarget;
    try {
      await navigator.clipboard.writeText(view.state.doc.toString());
      flash(button, "Copied code");
    } catch {
      flash(button, "Copy blocked by browser");
    }
  });
  $("download").addEventListener("click", async (ev) => {
    const button = ev.currentTarget;
    if (!good) return;
    try {
      const target = name;
      const { data } = await ask("schem", { name: target, source: view.state.doc.toString() });
      const url = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
      el("a", { href: url, download: `${target}.schem` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      flash(button, `Downloaded ${target}.schem`);
    } catch {
      flash(button, "Download failed, try again");
    }
  });
  $("reset").addEventListener("click", () => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: info[name].source } });
  });

  return {
    open(next) {
      shut();
      clearTimeout(timer);
      name = next;
      loading = true;
      view.setState(EditorState.create({ doc: edits[name] ?? info[name].source, extensions }));
      loading = false;
      const { size, count } = info[name];
      const [w, h, l] = size;
      $("reset").disabled = !edits[name] || edits[name] === info[name].source;
      report({ ok: true, diagnostics: [], stats: { blocks: count, size: [w, h, l] } });
      if (edits[name]) run();
    },
    leave: shut,
  };
}
