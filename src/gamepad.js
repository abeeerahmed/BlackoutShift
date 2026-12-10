// Pure W3C Gamepad mapper for Android Bluetooth/USB controllers (Backbone, Xbox, PS, Kishi)

export const GAMEPAD_DEADZONE = 0.2;

export function applyRadialDeadzone(x, y, deadzone = GAMEPAD_DEADZONE) {
  const rx = Number.isFinite(x) ? x : 0;
  const ry = Number.isFinite(y) ? y : 0;
  const mag = Math.hypot(rx, ry);
  if (mag <= deadzone) return { x: 0, y: 0, mag: 0 };
  const clamped = Math.min(1, mag);
  const scaled = (clamped - deadzone) / Math.max(0.001, 1 - deadzone);
  const nx = rx / mag;
  const ny = ry / mag;
  return { x: nx * scaled, y: ny * scaled, mag: scaled };
}

function isBtnPressed(buttons, idx) {
  const b = buttons?.[idx];
  if (!b) return false;
  return Boolean(b.pressed || (typeof b.value === 'number' && b.value > 0.55));
}

export function pollGamepadInput(gamepad, prevPressed = {}) {
  if (!gamepad || gamepad.connected === false) {
    return {
      active: false,
      mx: 0,
      my: 0,
      aimAngle: null,
      sprint: false,
      edges: {
        interact: false,
        crouchToggle: false,
        bolt: false,
        light: false,
        sonar: false,
        beamMode: false,
        pause: false,
        quickFlip: false,
        gadget: null,
      },
      nextPressed: {},
    };
  }

  const axes = gamepad.axes || [];
  const buttons = gamepad.buttons || [];
  const left = applyRadialDeadzone(axes[0] || 0, axes[1] || 0);
  const right = applyRadialDeadzone(axes[2] || 0, axes[3] || 0, 0.28);

  // Standard Gamepad mapping:
  // 0: A/Cross (Interact), 1: B/Circle (Sneak toggle), 2: X/Square (Bolt), 3: Y/Triangle (Flashlight)
  // 4: LB (Sonar), 5: RB (Hold Sprint), 6: LT (Beam Mode), 7: RT (Hold Sprint alt)
  // 8: Back/Select (Minimap), 9: Start (Pause), 10/11: L3/R3 (180 Quick Flip)
  // 12..15: D-Pad Up/Down/Left/Right -> Hotbar gadgets (flare, cell, emp, smoke)
  const pressed = {
    a: isBtnPressed(buttons, 0),
    b: isBtnPressed(buttons, 1),
    x: isBtnPressed(buttons, 2),
    y: isBtnPressed(buttons, 3),
    lb: isBtnPressed(buttons, 4),
    rb: isBtnPressed(buttons, 5),
    lt: isBtnPressed(buttons, 6),
    rt: isBtnPressed(buttons, 7),
    select: isBtnPressed(buttons, 8),
    start: isBtnPressed(buttons, 9),
    r3: isBtnPressed(buttons, 11),
    up: isBtnPressed(buttons, 12),
    down: isBtnPressed(buttons, 13),
    left: isBtnPressed(buttons, 14),
    right: isBtnPressed(buttons, 15),
  };

  const edge = (k) => Boolean(pressed[k] && !prevPressed[k]);

  let gadget = null;
  if (edge('up')) gadget = 'flare';
  else if (edge('right')) gadget = 'emp';
  else if (edge('down')) gadget = 'cell';
  else if (edge('left')) gadget = 'smoke';

  const anyActive =
    left.mag > 0 ||
    right.mag > 0 ||
    Object.values(pressed).some(Boolean);

  return {
    active: anyActive,
    mx: left.x,
    my: left.y,
    aimAngle: right.mag > 0 ? Math.atan2(right.y, right.x) : null,
    sprint: pressed.rb || pressed.rt,
    edges: {
      interact: edge('a'),
      crouchToggle: edge('b'),
      bolt: edge('x'),
      light: edge('y'),
      sonar: edge('lb'),
      beamMode: edge('lt'),
      minimap: edge('select'),
      pause: edge('start'),
      quickFlip: edge('r3'),
      gadget,
    },
    nextPressed: pressed,
  };
}
