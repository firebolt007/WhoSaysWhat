import type { Artwork } from "./artwork";

// Saved by the drawing editor (app/takasugi-sit.html). Layers run from back to front.
export const readingBookArt: Artwork = {
  viewBox: "-50 -45 100 90",
  layers: [
    { id: "back", fill: "#b5bcc0", d: "M-43 -17 Q-20 -19 0 -9 Q20 -19 43 -17 L40 19 Q17 17 0 25 Q-17 17 -40 19 Z" },
    { id: "paper", fill: "#ffedc4", d: "M-40 -20 Q-17 -21 0 -11 Q17 -21 40 -20 L38 14 Q18 14 0 21 Q-18 14 -38 14 Z" },
    { id: "paper-top", fill: "#fffaf0", d: "M-37 -23 Q-20 -24 0 -12 Q20 -24 37 -23 L38 -14 L0 -5 L-38 -14 Z" },
    { id: "turning-page", fill: "#fff5d6", stroke: "#d7ac61", width: 1.1, d: "M0 -9 Q18 -22 36 -21 L36 8 Q18 1 0 18 Z" },
    { id: "left-cover", fill: "#d6d6d6", d: "M0 -7 Q-18 -16 -43 -15 L-40 18 Q-17 16 0 24 Z" },
    { id: "left-trim", stroke: "#d7ac61", width: 1.4, d: "M-3 -5 Q-20 -12 -39 -12 L-37 15 Q-19 14 -3 20 Z" },
    { id: "right-cover", fill: "#d6d6d6", d: "M0 -7 Q18 -16 43 -15 L40 18 Q17 16 0 24 Z" },
    { id: "right-trim", stroke: "#d7ac61", width: 1.4, d: "M3 -5 Q20.3 -12.8 39 -12 L37 15 Q19 14 3 20 Z" },
    { id: "label", fill: "#ffedc4", d: "M24 -8 L30 -8 Q31 -8 31 -7 L31 8 Q31 9 30 9 L24 9 Q23 9 23 8 L23 -7 Q23 -8 24 -8 Z" },
    { id: "title", fill: "#26485d", d: "M25 -5 L29 -5 L29 -3 L25 -3 Z" },
    { id: "subtitle", fill: "#26485d", d: "M25 0 L29 0 L29 1 L25 1 Z" },
    { id: "seal", fill: "#c75842", d: "M27 3.5 C29 3.5 29 6.5 27 6.5 C25 6.5 25 3.5 27 3.5 Z" },
    { id: "spine", fill: "#c2c2c2", d: "M-2 -7 L2 -7 L2 24 L-2 24 Z" },
    { id: "ribbon", fill: "#bd4d43", d: "M5 22 L8 21 L9 30 L7 28 L5 31 Z" },
  ],
};
