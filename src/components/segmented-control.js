/**
 * @fileoverview <segmented-control> Light DOM behavioral Web Component.
 * Generates mutually exclusive <button> options from an array of data descriptors,
 * manages aria-pressed state and keyboard arrow navigation, and emits 'selection-change'.
 */

import { createElement } from '../ui/domBuilder.js';

/** @typedef {import('../ui/controlsSchema.js').SegmentedOption} SegmentedOption */

export class SegmentedControlElement extends HTMLElement {
  constructor() {
    super();
    /** @type {SegmentedOption[]} */
    this._options = [];
    /** @type {string} */
    this._value = '';
    /** @type {HTMLButtonElement[]} */
    this._buttons = [];
  }

  connectedCallback() {
    if (!this.hasAttribute('role')) {
      this.setAttribute('role', 'group');
    }
    this.addEventListener('keydown', this._onKeyDown);
  }

  disconnectedCallback() {
    this.removeEventListener('keydown', this._onKeyDown);
  }

  /**
   * Populate buttons dynamically from an array of { value, label } descriptors.
   * @param {SegmentedOption[]} options
   * @param {string} [initialValue]
   */
  setOptions(options, initialValue) {
    this._options = options;
    this._value = initialValue ?? options[0]?.value ?? '';
    this._renderButtons();
  }

  /**
   * Synchronize active button state without emitting an event.
   * @param {string} value
   */
  setValue(value) {
    this._value = value;
    for (const btn of this._buttons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.value === value));
    }
  }

  /**
   * Update button labels in place when option values match, preserving DOM nodes and keyboard focus.
   * @param {SegmentedOption[]} options
   */
  setOptionLabels(options) {
    if (options.length !== this._buttons.length) {
      this.setOptions(options, this._value);
      return;
    }
    for (let i = 0; i < options.length; i++) {
      const btn = this._buttons[i];
      if (btn.dataset.value !== options[i].value) {
        this.setOptions(options, this._value);
        return;
      }
    }
    this._options = options;
    for (let i = 0; i < options.length; i++) {
      if (this._buttons[i].textContent !== options[i].label) {
        this._buttons[i].textContent = options[i].label;
      }
    }
  }

  /**
   * @returns {string}
   */
  get value() {
    return this._value;
  }

  _renderButtons() {
    this.replaceChildren();
    this._buttons = this._options.map((opt) => {
      const btn = createElement('button', {
        textContent: opt.label,
        attrs: {
          type: 'button',
          'aria-pressed': String(opt.value === this._value),
        },
        dataset: { value: opt.value },
        on: {
          click: () => this._select(opt.value),
        },
      });
      this.appendChild(btn);
      return btn;
    });
  }

  /**
   * @param {string} nextValue
   */
  _select(nextValue) {
    if (nextValue === this._value) return;
    this.setValue(nextValue);
    this.dispatchEvent(
      new CustomEvent('selection-change', {
        detail: nextValue,
        bubbles: true,
      })
    );
  }

  /**
   * Support Left/Right arrow keyboard navigation within segmented button groups.
   * @param {KeyboardEvent} e
   */
  _onKeyDown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const idx = this._buttons.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement));
    if (idx === -1) return;

    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (idx + dir + this._buttons.length) % this._buttons.length;
    const nextBtn = this._buttons[nextIdx];
    nextBtn.focus();
    if (nextBtn.dataset.value) {
      this._select(nextBtn.dataset.value);
    }
  };
}

if (!customElements.get('segmented-control')) {
  customElements.define('segmented-control', SegmentedControlElement);
}
