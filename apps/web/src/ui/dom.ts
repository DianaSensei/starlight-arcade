/** A tiny way to build DOM without a framework. */
export interface Attrs {
  /** class names, space separated */
  cls?: string;
  text?: string;
  title?: string;
  disabled?: boolean;
  type?: string;
  value?: string;
  placeholder?: string;
  maxLength?: number;
  /** CSS properties; keys starting with `--` are custom properties. */
  style?: Partial<CSSStyleDeclaration> & Record<string, string | undefined>;
  /** data-* attributes */
  data?: Record<string, string>;
  onclick?: (e: MouseEvent) => void;
}

export type Child = Node | string | null | false | undefined;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (attrs.cls) e.className = attrs.cls;
  if (attrs.text !== undefined) e.textContent = attrs.text;
  if (attrs.title) e.title = attrs.title;
  if (attrs.style) for (const [k, v] of Object.entries(attrs.style)) if (typeof v === 'string') (k.startsWith('--') ? e.style.setProperty(k, v) : Object.assign(e.style, { [k]: v }));
  if (attrs.data) for (const [k, v] of Object.entries(attrs.data)) e.dataset[k] = v;
  if (attrs.onclick) e.addEventListener('click', attrs.onclick as EventListener);
  if (e instanceof HTMLButtonElement) {
    e.type = 'button';
    if (attrs.disabled) e.disabled = true;
  }
  if (e instanceof HTMLInputElement) {
    if (attrs.type) e.type = attrs.type;
    if (attrs.value !== undefined) e.value = attrs.value;
    if (attrs.placeholder) e.placeholder = attrs.placeholder;
    if (attrs.maxLength) e.maxLength = attrs.maxLength;
  }
  for (const c of children) if (c !== null && c !== false && c !== undefined) e.append(c);
  return e;
}

export function clear(e: Element): void {
  e.replaceChildren();
}

/** Re-renders only when the state changed (compared as JSON; the states are small). */
export class Keyed {
  private last = '';
  changed(state: unknown): boolean {
    const k = JSON.stringify(state);
    if (k === this.last) return false;
    this.last = k;
    return true;
  }
  reset(): void {
    this.last = '';
  }
}
