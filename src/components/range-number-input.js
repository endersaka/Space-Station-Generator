/**
 * @fileoverview <range-number-input> Light DOM behavioral Web Component.
 * Hydrates #range-number-template, synchronizes paired <input type="range"> and
 * <input type="number"> controls, preserves optional [slot="unit-toggle"] children,
 * and emits normalized 'value-change' events.
 */

import { cloneTemplate } from '../ui/domBuilder.js';

/**
 * @typedef {Object} RangeFieldConfig
 * @property {string} [label]
 * @property {string} [ariaLabel]
 * @property {number} [min]
 * @property {number} [max]
 * @property {number} [step]
 * @property {number} [value]
 */

let instanceCounter = 0;

export class RangeNumberInputElement extends HTMLElement {
  constructor() {
    super();
    this._initialized = false;
    /** @type {HTMLLabelElement | null} */
    this._labelEl = null;
    /** @type {HTMLInputElement | null} */
    this._rangeEl = null;
    /** @type {HTMLInputElement | null} */
    this._numberEl = null;
    /** @type {RangeFieldConfig | null} */
    this._pendingConfig = null;
  }

  connectedCallback() {
    if (!this._initialized) {
      this._initialized = true;

      // Capture any declarative Light DOM unit-toggle element before hydrating template
      const slottedToggle = this.querySelector('[slot="unit-toggle"]');
      const fragment = cloneTemplate('range-number-template');

      const labelRow = fragment.querySelector('[data-slot="label-row"]');
      this._labelEl = fragment.querySelector('[data-slot="label"]');
      this._rangeEl = fragment.querySelector('[data-slot="range"]');
      this._numberEl = fragment.querySelector('[data-slot="number"]');

      const inputId = `range-field-${this.dataset.field ?? ++instanceCounter}`;
      if (this._labelEl && this._rangeEl) {
        this._rangeEl.id = inputId;
        this._labelEl.setAttribute('for', inputId);
      }

      if (slottedToggle && labelRow) {
        labelRow.appendChild(slottedToggle);
      }

      this.appendChild(fragment);

      this._rangeEl?.addEventListener('input', () => {
        this._emitValue(Number(this._rangeEl?.value));
      });
      this._numberEl?.addEventListener('change', () => {
        this._emitValue(Number(this._numberEl?.value));
      });

      if (this._pendingConfig) {
        this.configure(this._pendingConfig);
        this._pendingConfig = null;
      }
    }
  }

  /**
   * Configure label, bounds, step, and current value.
   * @param {RangeFieldConfig} cfg
   */
  configure(cfg) {
    if (!this._initialized) {
      this._pendingConfig = { ...this._pendingConfig, ...cfg };
      return;
    }

    if (cfg.label !== undefined && this._labelEl) {
      this._labelEl.textContent = cfg.label;
    }

    if (cfg.ariaLabel !== undefined && this._numberEl) {
      this._numberEl.setAttribute('aria-label', cfg.ariaLabel);
    }

    for (const input of [this._rangeEl, this._numberEl]) {
      if (!input) continue;
      if (cfg.min !== undefined) input.min = String(cfg.min);
      if (cfg.max !== undefined) input.max = String(cfg.max);
      if (cfg.step !== undefined) input.step = String(cfg.step);
      if (cfg.value !== undefined) input.value = String(cfg.value);
    }
  }

  /**
   * @param {number} val
   */
  _emitValue(val) {
    if (!Number.isFinite(val)) return;
    this.configure({ value: val });
    this.dispatchEvent(
      new CustomEvent('value-change', {
        detail: {
          field: this.dataset.field ?? '',
          value: val,
        },
        bubbles: true,
      })
    );
  }
}

if (!customElements.get('range-number-input')) {
  customElements.define('range-number-input', RangeNumberInputElement);
}
