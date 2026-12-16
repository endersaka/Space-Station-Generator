/**
 * @fileoverview <collapsible-dock> Light DOM behavioral Web Component.
 * Manages expand/collapse disclosure state on an HTML control dock and binds
 * any [data-action="collapse"] trigger button plus optional 'H' shortcut.
 */

export class CollapsibleDockElement extends HTMLElement {
  constructor() {
    super();
    this._collapsed = false;
  }

  connectedCallback() {
    this._syncAttributes();
    this.addEventListener('click', this._onClick);
    window.addEventListener('keydown', this._onKeyDown);
  }

  disconnectedCallback() {
    this.removeEventListener('click', this._onClick);
    window.removeEventListener('keydown', this._onKeyDown);
  }

  /**
   * @param {boolean} collapsed
   */
  setCollapsed(collapsed) {
    this._collapsed = Boolean(collapsed);
    this._syncAttributes();
  }

  /**
   * @returns {boolean}
   */
  get collapsed() {
    return this._collapsed;
  }

  _syncAttributes() {
    if (this._collapsed) {
      this.setAttribute('collapsed', '');
    } else {
      this.removeAttribute('collapsed');
    }

    const trigger = this.querySelector('[data-action="collapse"]');
    if (trigger) {
      trigger.setAttribute('aria-expanded', String(!this._collapsed));
      trigger.textContent = this._collapsed ? 'Expand Controls' : 'Collapse';
    }
  }

  /**
   * @param {MouseEvent} e
   */
  _onClick = (e) => {
    const target = /** @type {HTMLElement | null} */ (e.target);
    if (target?.closest('[data-action="collapse"]')) {
      this.setCollapsed(!this._collapsed);
    }
  };

  /**
   * @param {KeyboardEvent} e
   */
  _onKeyDown = (e) => {
    if (e.key !== 'h' && e.key !== 'H') return;
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA') return;
    this.setCollapsed(!this._collapsed);
  };
}

if (!customElements.get('collapsible-dock')) {
  customElements.define('collapsible-dock', CollapsibleDockElement);
}
