// The drawing editor works on an SVG element. The project keeps the same
// layers as code (src/chibi/artwork.ts). Convert between the two here.

const escape = value => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function toSvg({ viewBox, layers }) {
  const paths = layers.map(({ id, fill = "none", stroke, width = 1, d }) => {
    const line = stroke ? { stroke, "stroke-width": width } : {};
    const attributes = Object.entries({ id, fill, ...line, d });
    return "  <path " + attributes.map(([key, value]) => key + '="' + escape(value) + '"').join(" ") + "/>";
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + viewBox + '">\n' + paths.join("\n") + "\n</svg>\n";
}

export function fromSvg(svg) {
  const layers = Array.from(svg.children, path => {
    const fill = path.getAttribute("fill");
    const stroke = path.getAttribute("stroke");
    return {
      id: path.id,
      ...(fill && fill !== "none" ? { fill } : {}),
      ...(stroke ? { stroke, width: Number(path.getAttribute("stroke-width") ?? 1) } : {}),
      d: path.getAttribute("d"),
    };
  });
  return { viewBox: svg.getAttribute("viewBox"), layers };
}

/** The whole source file, ready to save over the one in src/chibi. */
export function toCode(name, { viewBox, layers }) {
  const lines = layers.map(layer =>
    "    { " + Object.entries(layer).map(([key, value]) => key + ": " + JSON.stringify(value)).join(", ") + " },");
  return 'import type { Artwork } from "./artwork";\n\n' +
    "// Saved by the drawing editor (app/takasugi-sit.html). Layers run from back to front.\n" +
    "export const " + name + ": Artwork = {\n" +
    "  viewBox: " + JSON.stringify(viewBox) + ",\n  layers: [\n" + lines.join("\n") + "\n  ],\n};\n";
}
