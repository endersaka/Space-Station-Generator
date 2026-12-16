/**
 * @fileoverview Entry module registering behavioral Web Components and booting the app controller.
 */

import './components/segmented-control.js';
import './components/range-number-input.js';
import './components/collapsible-dock.js';
import { initStationApp } from './app/stationController.js';

initStationApp();
