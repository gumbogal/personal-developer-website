export const config = {
  // Small decorative bubbles behind the larger project bubbles.
  backgroundBubbles: {
    count: 400, // Number of background bubbles to generate.
    movement: {
      speedMin: 0.001, // Slowest sideways movement.
      speedMax: 0.006, // Fastest sideways movement.
      depthSpeedMin: 0.08, // Slowest movement toward or away from the camera.
      depthSpeedMax: 0.16, // Fastest movement toward or away from the camera.

      driftMin: 0.000001, // Minimum drift amount for the background bubbles.
      driftMax: 0.00001, // Maximum drift amount for the background bubbles.
      driftFrequency: 0.0001, // Frequency of the drift oscillation for the background bubbles.
    },
    appearance: {
      sizeMin: 0.15, // Minimum size of the background bubbles.
      sizeMax: 0.5, // Maximum size of the background bubbles.
      depthPathMin: -8, // Farthest Z position in the depth-travel path.
      depthPathMax: 4.8, // Nearest Z position in the depth-travel path.
      depthTravelChance: 0, // Chance that each bubble moves along the depth path.

      pulseAmplitude: 0.009, // Amplitude of the pulsing effect for the background bubbles.
      pulseFrequency: 5 + Math.random() * 5.2, // Frequency of the pulsing effect for the background bubbles.
      pulsePhaseOffset: 1.2, // Offsets each bubble's pulse so they do not move in sync.

      depthMin: -2, // Minimum depth (z-position) of the background bubbles.
      depthMax: -2, // Maximum depth (z-position) of the background bubbles.

      spawnPadding: 1, // Distance outside the visible area background bubbles can spawn.
      initialPadding: 0.1, // Distance to the edge how close background bubbles can spawn.
    },
    material: {
      fillOpacity: 0.6, // Opacity of the fill material for the background bubbles.
      outlineOpacity: 0.22, // Opacity of the outline material for the background bubbles.
    },
    colors: {
      fill: 0x7197d1, // Fill color of the background bubbles.
      outline: 0x9bcfff, // Outline color of the background bubbles.
    },
  },

  projectBubbles: {
    // Larger bubbles that display the projects and use the soft-body solver.
    count: 5, // Number of project bubbles to generate.
    movement: {
      speedMin: 0.001, // Minimum speed of the project bubbles.
      speedMax: 0.006, // Maximum speed of the project bubbles.
      maxSpeed: 0.015, // Maximum speed of the project bubbles.
      randomForceX: 0.0005, // Random force applied to the project bubbles' X axis for gentle movement.
      randomForceY: 0.0005, // Random force applied to the project bubbles' Y axis for gentle movement.
    },
    appearance: {
      sizeMin: 0.6, // Minimum size of the project bubbles.
      sizeMax: 1.2, // Maximum size of the project bubbles.

      pulseAmplitude: 0.009, // How much the bubble gently grows and shrinks.
      pulseFrequency: 5 + Math.random() * 5.2, // How quickly it pulses.
      pulsePhaseOffset: 1.2, // Varies when each bubble reaches its largest size.

      waveAmplitude: 0.055, // Strength of the slow ripples across the surface.
      waveFrequency: 5.0, // Spacing between ripples.
      waveSpeed: 2.0, // How quickly ripples travel.
      wavePhaseOffset: 1.2, // Gives bubbles different ripple timing.
    },
    colors: [0x8ecae6, 0xffafcc, 0xcdb4db, 0xb7e4c7, 0xffd6a5], // Random fill color for each bubble.
    material: {
      fillOpacity: 0.3, // Opacity of the fill material for the project bubbles.
      outlineOpacity: 0.5, // Opacity of the outline material for the project bubbles.
    },
    glow: {
      opacity: 0.08, // Opacity of the glow around the project bubbles.
      scale: 1.15, // Scale of the glow around the project bubbles.
    },
    meshDetail: 6, // Level of detail for the project bubble meshes (higher = more vertices).
  },
};
