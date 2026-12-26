// A picture pivots at the middle of its visible hem. Lean is in radians
// (positive to the right), stretch is the change in height as a fraction
// of the resting height (positive upwards). Velocities are per second.
interface Axis {
  readonly value: number;
  readonly velocity: number;
}

export interface SpringState {
  readonly lean: Axis;
  readonly stretch: Axis;
}

export type SpringEvent =
  /** While held, use the state at grab time and total pointer travel in scene pixels. */
  | { type: "pull"; dx: number; dy: number; height: number }
  /** Add velocity without jumping to a different position. */
  | { type: "impulse"; lean: number; stretch: number }
  /** Once released, advance the free oscillation by dt milliseconds. */
  | { type: "tick"; dt: number };

const ZERO: Axis = Object.freeze({ value: 0, velocity: 0 });
export const SPRING_REST: SpringState = Object.freeze({ lean: ZERO, stretch: ZERO });

// Period in ms, exponential decay rate per second. The shorter vertical
// rebound settles first. Limit the energy even if several pushes coincide.
function oscillator(period: number, decay: number, limit: number) {
  const frequency = (2 * Math.PI * 1000) / period;
  const stiffness = frequency ** 2 + decay ** 2;
  return {
    pull(from: Axis, travel: number): Axis {
      const value = Math.max(-limit, Math.min(limit, from.value + travel));
      return value === 0 ? ZERO : { value, velocity: 0 };
    },
    impulse({ value, velocity }: Axis, speed: number): Axis {
      // Potential + kinetic energy cannot exceed that of a full pull at rest.
      const max = Math.sqrt(stiffness * Math.max(0, limit ** 2 - value ** 2));
      return { value, velocity: Math.max(-max, Math.min(max, velocity + speed)) };
    },
    advance(axis: Axis, seconds: number): Axis {
      if (axis === ZERO) return ZERO;
      // Exact solution of x'' + 2 decay x' + stiffness x = 0. No substeps
      // or per-frame damping, including after a long pause.
      const envelope = Math.exp(-decay * seconds);
      if (envelope === 0) return ZERO;
      const cos = Math.cos(frequency * seconds);
      const sin = Math.sin(frequency * seconds) / frequency;
      const { value: x, velocity: v } = axis;
      const value = envelope * (x * cos + (v + decay * x) * sin);
      const velocity = envelope * (v * cos - (stiffness * x + decay * v) * sin);
      // At a zero crossing the speed can still be high. Stop only when
      // even the remaining energy cannot move the tip by 0.05% of its height.
      return value ** 2 + velocity ** 2 / stiffness < 0.0005 ** 2
        ? ZERO
        : { value, velocity };
    },
  };
}

const lean = oscillator(520, 3, (22 * Math.PI) / 180);
const stretch = oscillator(340, 5, 0.14);

/** Call with still=true to discard all stored motion, including a held pull. */
export function updateSpring(state: SpringState, event: SpringEvent, still = false): SpringState {
  if (still) return SPRING_REST;
  switch (event.type) {
    case "pull": {
      const { dx, dy, height } = event;
      if (!Number.isFinite(height) || height <= 0) return SPRING_REST;
      return {
        lean: lean.pull(state.lean, dx / height),
        stretch: stretch.pull(state.stretch, -dy / height),
      };
    }
    case "impulse":
      return {
        lean: lean.impulse(state.lean, event.lean),
        stretch: stretch.impulse(state.stretch, event.stretch),
      };
    case "tick": {
      if (state === SPRING_REST || !Number.isFinite(event.dt) || event.dt <= 0) return state;
      const seconds = event.dt / 1000;
      const x = lean.advance(state.lean, seconds);
      const y = stretch.advance(state.stretch, seconds);
      return x === ZERO && y === ZERO ? SPRING_REST : { lean: x, stretch: y };
    }
  }
}
