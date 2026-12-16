/**
 * @fileoverview Telemetry strip renderer hydrating #telemetry-metric-template
 * from TELEMETRY_METRICS data and updating <output> nodes in place.
 */

import { TELEMETRY_METRICS } from './controlsSchema.js';
import { cloneTemplate, createElement } from './domBuilder.js';

/** @typedef {import('../types/stationTypes.js').PhysicsResult} PhysicsResult */

const numberFormatter = new Intl.NumberFormat('en-US');

/**
 * Mount and manage the live telemetry strip inside an existing HTML host element.
 * @param {HTMLElement} container
 */
export function createTelemetryView(container) {
  /** @type {Record<string, HTMLOutputElement>} */
  const outputs = {};

  TELEMETRY_METRICS.forEach((metric, index) => {
    if (index > 0) {
      container.appendChild(
        createElement('div', {
          className: 'telemetry-divider',
          attrs: { 'aria-hidden': 'true' },
        })
      );
    }

    const fragment = cloneTemplate('telemetry-metric-template');
    const labelEl = fragment.querySelector('[data-slot="label"]');
    const valuesEl = fragment.querySelector('[data-slot="values"]');

    if (labelEl) labelEl.textContent = metric.label;

    if (valuesEl) {
      metric.outputs.forEach((item, outIdx) => {
        if (outIdx > 0) {
          valuesEl.appendChild(
            createElement('span', { className: 'telemetry-unit', textContent: '/' })
          );
        }

        const outEl = createElement('output', {
          className: 'telemetry-value',
          textContent: item.initial,
          attrs: { 'data-testid': item.testId },
        });
        outputs[item.key] = outEl;

        valuesEl.appendChild(outEl);
        valuesEl.appendChild(
          createElement('span', { className: 'telemetry-unit', textContent: item.unit })
        );
      });
    }

    container.appendChild(fragment);
  });

  // Comfort status indicator (explicit glyph + label, never hue-only)
  container.appendChild(
    createElement('div', {
      className: 'telemetry-divider',
      attrs: { 'aria-hidden': 'true' },
    })
  );

  const statusGlyphEl = createElement('span', {
    textContent: '●',
    attrs: { 'aria-hidden': 'true' },
  });
  const statusTextEl = createElement('span', { textContent: 'Comfort Optimal' });
  const statusEl = createElement(
    'div',
    {
      className: 'telemetry-status',
      attrs: { 'data-testid': 'telemetry-status', 'data-state': 'optimal' },
    },
    [statusGlyphEl, statusTextEl]
  );
  container.appendChild(statusEl);

  return {
    /**
     * Update numeric <output> elements and comfort status from solved physics.
     * @param {PhysicsResult} physics
     */
    update(physics) {
      outputs.rpm.textContent = physics.rpm.toFixed(2);
      outputs.gravityG.textContent = physics.gravityG.toFixed(2);
      outputs.gravityMs2.textContent = physics.gravityMs2.toFixed(2);
      outputs.velocity.textContent = physics.tangentialVelocityMs.toFixed(1);
      outputs.habitableVolume.textContent = numberFormatter.format(physics.habitableVolumeM3);
      outputs.maxCrew.textContent = numberFormatter.format(physics.maxSustainableCrew);

      statusEl.dataset.state = physics.comfortStatus;

      if (physics.comfortStatus === 'clamped') {
        statusGlyphEl.textContent = '▲';
        statusTextEl.textContent = 'Clamped to Comfort';
      } else if (physics.comfortStatus === 'caution') {
        statusGlyphEl.textContent = '◆';
        statusTextEl.textContent = 'Elevated Spin';
      } else {
        statusGlyphEl.textContent = '●';
        statusTextEl.textContent = 'Comfort Optimal';
      }
    },
  };
}
