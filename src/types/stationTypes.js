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
 * @typedef {'overview' | 'hub' | 'ring' | 'oberon' | 'uranus' | 'solar-system'} CameraPreset
 */

/**
 * @typedef {'dramatic' | 'true-scale'} FramingMode
 */

/**
 * @typedef {'manual' | 'jpl-live'} EphemerisMode
 */

/**
 * @typedef {'optimal' | 'caution' | 'clamped'} ComfortStatus
 */

/**
 * @typedef {'low' | 'medium' | 'high'} DetailLevel
 */

/**
 * @typedef {Object} SmallBodyEntry
 * @property {string} id
 * @property {string} name
 * @property {string} fullname
 * @property {string} spkid
 * @property {string} [orbitClass]
 * @property {boolean} isHyperbolic
 * @property {boolean} isParabolic
 * @property {number} radiusKm
 * @property {string} color
 * @property {import('../physics/keplerSolver.js').OrbitalElements} elements
 */

/**
 * @typedef {Object} OrbitalConfig
 * @property {FramingMode} framingMode - Dramatic comic / orrery framing vs astronomically accurate angular scale.
 * @property {EphemerisMode} ephemerisMode - Manual comic pose vs live JPL VSOP87 + Kepler + Horizons Julian clock.
 * @property {string} hostBodyId - Search/SPK ID of the Solar System body orbited by the habitat station (default '704' Oberon).
 * @property {string} focusTarget - Active floating-origin focus target ('station', 'sun', or any body/spacecraft ID).
 * @property {number} simulationJd - Active ephemeris Julian Day when ephemerisMode === 'jpl-live'.
 * @property {number} timeWarpDaysPerSec - Simulation time progression rate in Julian days per real second.
 * @property {boolean} showUranus - Whether Uranus/parent planet and rings are visible in orbital view.
 * @property {boolean} showOrbitLines - Whether ecliptic orbit curves are rendered.
 * @property {boolean} showSpacecraft - Whether NASA JPL Horizons spacecraft trajectories are rendered.
 * @property {boolean} showAllMoons - Whether all 68 Solar System planetary moons are rendered.
 * @property {boolean} orbitalMotion - Whether orbital progression is active.
 * @property {number} orbitalPhaseDeg - Manual synchronous orbital phase angle around Uranus in degrees [0, 360].
 * @property {number} sunAngleDeg - Manual solar illumination azimuth angle in degrees [0, 360].
 * @property {SmallBodyEntry[]} smallBodies - Live-loaded JPL SBDB asteroids and comets in the simulation.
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
 * @property {OrbitalConfig} orbital - Full Solar System & host orbital environment configuration.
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
