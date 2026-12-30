import type { Artwork } from "./artwork";

// Saved by the drawing editor (app/takasugi-sit.html). Layers run from back to front.
export const shamisenArt: Artwork = {
  viewBox: "-40 -90 200 180",
  layers: [
    { id: "tail", fill: "#ffedc4", d: "M-30 -5 Q-26 -7 -17 -3 L-17 3 Q-26 7 -30 5 Z" },
    { id: "body-side", fill: "#cabda0", d: "M-20 -21 Q0 -25 20 -21 Q26 0 21 23 Q0 28 -21 23 Q-26 0 -20 -21 Z" },
    { id: "body-rim", fill: "#d9cbab", d: "M-20 -21 Q0 -25 20 -21 Q26 0 21 19.5 Q0 24 -21 19.5 Q-26 0 -20 -21 Z" },
    { id: "skin", fill: "#e6ebef", d: "M-17.5 -18 Q0 -21 17.5 -18 Q21.5 0 18 16.5 Q0 20 -18 16.5 Q-21.5 0 -17.5 -18 Z" },
    { id: "skin-shade", fill: "#d9ddde", d: "M17.5 -18 Q21.5 0 18 16.5 Q0 20 -18 16.5 Q10 13 17.5 -18 Z" },
    { id: "cover-trim", stroke: "#d7ac61", width: 1.4, d: "M-14.5 -15.5 Q0 -18.5 14.5 -15.5" },
    { id: "cover", fill: "#40657d", d: "M-15 -23.5 Q0 -27 15 -23.5 L14.5 -13 Q0 -16 -14.5 -13 Z" },
    { id: "peg-back", fill: "#40657d", d: "M124 2 L129 2 L131 16 Q127 20 122 16 Z" },
    { id: "peg-one", fill: "#40657d", d: "M119 -2 L117 -17 Q121 -21 126 -17 L124 -2 Z" },
    { id: "peg-two", fill: "#40657d", d: "M130 -4 L129 -19 Q133 -23 138 -19 L135 -4 Z" },
    { id: "neck", fill: "#cabda0", d: "M18 -4.4 L118 -4 L118 4 L18 4.4 Z" },
    { id: "neck-light", fill: "#e9e0dd", d: "M18 -4.4 L118 -4 L118 -1.6 L18 -1.8 Z" },
    { id: "headstock", fill: "#d9cbab", d: "M116 -4.4 Q128 -7 140 -6 Q149 -7 152 -14 Q157 -13 156 -6 Q152 6 138 6 L116 4.4 Z" },
    { id: "headstock-light", fill: "#fbeeea", d: "M116 -4.4 Q128 -7 140 -6 Q149 -7 152 -14 Q152 -4 140 -3 Q128 -3 116 -1.4 Z" },
    { id: "strings", stroke: "#ffffff", width: 0.9, d: "M-18 -2.4 L122 -2 M-18 0 L126 0 M-18 2.4 L122 2" },
    { id: "bridge", fill: "#26485d", d: "M-12 -6 L-8.5 -6 L-8.5 6 L-12 6 Z" },
  ],
};
