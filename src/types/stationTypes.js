/**
 * @fileoverview Shared JSDoc type definitions for the Orbital Habitat Ring Generator.
 * Provides static analysis and IDE type checking in pure Vanilla JavaScript.
 */

/**
 * @typedef {'square' | 'rectangular' | 'circular'} CrossSectionShape
 */

/**
 * @typedef {'both' | 'positive' | 'negative'} AxisDirection
 */

/**
 * @typedef {'radius' | 'diameter'} SizeDisplayUnit
 */

/**
 * @typedef {'g' | 'ms2'} GravityDisplayUnit
 */

/**
 * @typedef {'overview' | 'hub' | 'ring' | 'oberon' | 'uranus'} CameraPreset
 */

/**
 * @typedef {'dramatic' | 'true-scale'} FramingMode
 */

/**
 * @typedef {'optimal' | 'caution' | 'clamped'} ComfortStatus
 */

/**
 * @typedef {'low' | 'medium' | 'high'} DetailLevel
 */

/**
 * @typedef {Object} OrbitalConfig
 * @property {FramingMode} framingMode - Dramatic comic framing vs astronomically accurate angular scale.
 * @property {boolean} showUranus - Whether Uranus and its ring plane are visible in the wider orbital view.
 * @property {boolean} orbitalMotion - Whether slow synchronous orbital progression is active.
 * @property {number} orbitalPhaseDeg - Synchronous orbital phase angle around Uranus in degrees [0, 360].
 * @property {number} sunAngleDeg - Solar illumination azimuth angle in degrees [0, 360].
 */

/**
 * @typedef {Object} CrossSectionDimensions
 * @property {number} squareEdgeM - Edge length in meters when shape is 'square'.
 * @property {number} rectWidthM - Radial/X width in meters when shape is 'rectangular'.
 * @property {number} rectHeightM - Axial/Z height in meters when shape is 'rectangular'.
 * @property {number} circleRadiusM - Cross-section tube radius in meters when shape is 'circular'.
 */

/**
 * @typedef {Object} CentralAxisConfig
 * @property {AxisDirection} direction - Extrusion direction along the central hub axis.
 * @property {number} lengthM - Extrusion length per active direction in meters.
 * @property {CrossSectionShape} shape - Cross-section shape of the central axis.
 * @property {CrossSectionDimensions} dimensions - Cross-section dimensions in meters.
 */

/**
 * @typedef {Object} AxialDockingBayConfig
 * @property {boolean} enabled - Whether this docking bay is present at its axial end.
 * @property {number} lengthM - Axial length of this docking bay in meters.
 * @property {CrossSectionShape} shape - Cross-section profile of this docking bay.
 * @property {CrossSectionDimensions} dimensions - Cross-section dimensions in meters.
 */

/**
 * @typedef {Object} DockingBaysConfig
 * @property {AxialDockingBayConfig} dorsal - Top (+Y) axial end docking bay configuration.
 * @property {AxialDockingBayConfig} ventral - Bottom (-Y) axial end docking bay configuration.
 */

/**
 * @typedef {Object} StationConfig
 * @property {CrossSectionShape} crossSectionShape - Ring cross-section profile type.
 * @property {CrossSectionDimensions} dimensions - Ring cross-section dimensions in meters.
 * @property {CentralAxisConfig} centralAxis - Central hub axial extrusion configuration.
 * @property {DockingBaysConfig} dockingBays - Optional axial end docking bays configuration.
 * @property {OrbitalConfig} orbital - Oberon & Uranus orbital environment configuration.
 * @property {number} ringRadiusM - Primary ring centerline radius in meters.
 * @property {number} targetGravityG - Desired artificial gravity in Earth g units.
 * @property {SizeDisplayUnit} sizeUnit - Whether UI presents ring/circle size as radius or diameter.
 * @property {GravityDisplayUnit} gravityUnit - Whether UI presents gravity input in g or m/s^2.
 * @property {number} spokeCount - Number of radial spokes connecting hub to ring.
 * @property {number} moduleCount - Number of structural/habitat modules around the ring.
 * @property {boolean} modular - Whether the ring is built as discrete segmented modules or a continuous hull.
 * @property {boolean} wireframe - Whether 3D station meshes render in wireframe mode.
 * @property {CameraPreset} cameraPreset - Active camera preset identifier.
 * @property {DetailLevel} detailLevel - Visual & geometric detail preset ('low' | 'medium' | 'high').
 */

/**
 * @typedef {Object} PhysicsResult
 * @property {number} effectiveRadiusM - Ring radius in meters.
 * @property {number} effectiveDiameterM - Ring diameter in meters.
 * @property {number} rpm - Solved spin rate in revolutions per minute.
 * @property {number} angularVelocityRadS - Angular velocity in radians per second.
 * @property {number} gravityMs2 - Resulting centripetal acceleration at rim (m/s^2).
 * @property {number} gravityG - Resulting artificial gravity in Earth g.
 * @property {number} tangentialVelocityMs - Rim tangential velocity (m/s).
 * @property {number} habitableVolumeM3 - Net pressurized habitable volume in cubic meters.
 * @property {number} maxSustainableCrew - Maximum sustainable long-duration crew capacity.
 * @property {boolean} clamped - True if any parameter was clamped to stay inside human comfort limits.
 * @property {string} clampReason - Human-readable explanation when clamped, or empty string.
 * @property {ComfortStatus} comfortStatus - Overall comfort assessment.
 */

export {};
