/**
 * @fileoverview Data-first DOM construction helpers using document.createElement()
 * and explicit attribute/property assignment (zero innerHTML).
 */

/**
 * @typedef {Object} ElementConfig
 * @property {string} [className]
 * @property {string} [textContent]
 * @property {Record<string, string | number | boolean | null | undefined>} [attrs]
 * @property {Record<string, string | number | boolean>} [dataset]
 * @property {Record<string, (event: Event) => void>} [on]
 */

/**
 * Create a DOM element from a declarative configuration object.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {ElementConfig} [config={}]
 * @param {Array<Node | string | null | undefined>} [children=[]]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function createElement(tag, config = {}, children = []) {
  const el = document.createElement(tag);

  if (config.className) {
    el.className = config.className;
  }

  if (config.textContent !== undefined) {
    el.textContent = config.textContent;
  }

  if (config.attrs) {
    for (const [name, value] of Object.entries(config.attrs)) {
      if (value === null || value === undefined || value === false) continue;
      el.setAttribute(name, value === true ? '' : String(value));
    }
  }

  if (config.dataset) {
    for (const [key, value] of Object.entries(config.dataset)) {
      el.dataset[key] = String(value);
    }
  }

  if (config.on) {
    for (const [eventName, handler] of Object.entries(config.on)) {
      el.addEventListener(eventName, handler);
    }
  }

  for (const child of children) {
    if (child === null || child === undefined) continue;
    el.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }

  return el;
}

/**
 * Clone a <template> fragment by ID from the document.
 * @param {string} templateId
 * @returns {DocumentFragment}
 */
export function cloneTemplate(templateId) {
  const tpl = document.getElementById(templateId);
  if (!(tpl instanceof HTMLTemplateElement)) {
    throw new Error(`Missing <template id="${templateId}"> in document`);
  }
  return /** @type {DocumentFragment} */ (tpl.content.cloneNode(true));
}
