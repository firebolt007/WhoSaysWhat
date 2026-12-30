import type { Artwork } from "./artwork";

// Saved by the drawing editor (app/takasugi-sit.html). Layers run from back to front.
export const letterArt: Artwork = {
  viewBox: "0 0 200 180",
  layers: [
    { id: "ink-shadow", fill: "#d9a877", d: "M33 146 L54 146 L53 155.5 L30 155.5 Z" },
    { id: "ink-stone", fill: "#26485d", d: "M35 143.5 L53 143.5 L52 153.5 L31 153.5 Z" },
    { id: "ink-pool", fill: "#5d829a", d: "M37.5 145.5 L50.5 145.5 L50 149 L36 149 Z" },
    { id: "paper-shadow", fill: "#d9a877", d: "M70 141 L140 141 L147 156 L62 157 Z" },
    { id: "paper", fill: "#fffaf0", d: "M70 138.5 L138 138.5 L144 154.5 L62 154.5 Z" },
    { id: "column", stroke: "#40657d", width: 1.5, d: "M96.5 152.5 L99.5 152 M98 153 Q98.8 150.5 97.6 148.6 M96.6 147.4 L99.4 146.6 M98.2 147 Q97.2 145 98.4 143.6 M97 142 L99.2 141.4" },
    { id: "roll-shade", fill: "#d9cbab", d: "M64 137 Q69 133 74 137 L69 156 Q62 160 55 156 Z" },
    { id: "roll", fill: "#fffaf0", d: "M64 137 Q67 133.5 71 135 L64 157.5 Q59 158 55 156 Z" },
    { id: "roll-tie", fill: "#bd4d43", d: "M61.5 145 L72 145 L71.2 148 L60.3 148 Z" },
    { id: "hold-shadow", fill: "#cbdfe7", d: "M165 124 Q170 142 153 147 Q140 152.5 127 151 Q118 149 121 143 Z" },
    { id: "hold", fill: "#eff5f5", d: "M164 121 Q168 138 152 144 Q140 149.5 127 148.5 Q117 146 122 140 Q135 137 147 121 Q156 113 164 121 Z" },
    { id: "hold-light", fill: "#fffdf5", d: "M147 121 Q156 113 160 118 Q150 122 143 133 Q134 142 121 143.5 Q119 142 122 140 Q135 137 147 121 Z" },
    { id: "write-shadow", fill: "#cbdfe7", d: "M35 124 Q30 142 47 146 Q69 152 88 141.5 Q96 135 90 129 Z" },
    { id: "brush-tip", fill: "#26485d", d: "M98 152 Q91 146 91.5 139.5 L96.5 136 Q101 143 98 152 Z" },
    { id: "brush-collar", fill: "#e9e0dd", d: "M91.5 139.5 L96.5 136 L94 132 L88.8 135.6 Z" },
    { id: "brush", fill: "#40657d", d: "M88.8 135.6 L94 132 L77 109.5 Q72.5 109 72 113 Z" },
    { id: "write", fill: "#eff5f5", d: "M36 121 Q32 137 48 142 Q68 148 86 138 Q95 131 88 124.5 Q80 121 72 127 Q60 130 52 121 Q44 113 36 121 Z" },
    { id: "write-light", fill: "#fffdf5", d: "M36 121 Q32 137 48 142 Q54 144 61 144 Q45 137 44 117 Q40 117 36 121 Z" },
  ],
};
