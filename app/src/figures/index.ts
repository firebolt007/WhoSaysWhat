// Backstage figures (doc/CHARACTER_PAGE_V2.md §3): how big each one is and
// what it does. Pure: the scene (home/scene.ts) draws what these decide.
// Randomness comes in as a function, so tests can repeat a walk. Distances
// are in scene pixels, times in milliseconds. The numbers are provisional.
//
// room.ts: the room, its furniture and the half-body slots.
// size.ts: how big a figure is drawn.
// machine.ts: the state machine (activities, events, effects, `update`).
// motion.ts: how each activity looks (`MOTION`, `poseOf`).
// spring.ts: a picture's damped tilt and stretch about its base.
// styles.ts: overrides of the motion table per body and character.

export * from "./room";
export * from "./size";
export * from "./machine";
export * from "./motion";
export * from "./spring";
export * from "./styles";
