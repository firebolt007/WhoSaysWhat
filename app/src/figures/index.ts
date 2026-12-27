// Backstage figures (doc/CHARACTER_PAGE_V2.md §3): how big each one is and
// what it does. Pure: the scene (home/scene.ts) draws what these decide.
// Randomness comes in as a function, so tests can repeat a walk. Distances
// are in scene pixels, times in milliseconds. The numbers are provisional.
//
// room.ts: the room, its furniture and the half-body slots.
// size.ts: how big a figure is drawn.
// machine.ts: the state machine (activities, events, effects, `update`).
// behaviour.ts: what a figure does next on its own (`BEHAVIOUR`, `choose`).
// meeting.ts: what happens when two figures bump (`MEETING`, `bumps`).
// reactions.ts: what a figure does back when the user does something to it
//   (`REACTIONS`, `reactionTo`).
// motion.ts: how each activity looks (`MOTION`, `poseOf`).
// spring.ts: a picture's damped tilt and stretch about its base.
// styles.ts: overrides of the motion table per body and character.

export * from "./room";
export * from "./size";
export * from "./machine";
export * from "./behaviour";
export * from "./meeting";
export * from "./reactions";
export * from "./motion";
export * from "./spring";
export * from "./styles";
