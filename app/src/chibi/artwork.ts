import { Graphics, GraphicsPath } from "pixi.js";

/** One flat shape. Use absolute M, L, Q, C and Z commands so the editor can move its points. */
export interface Layer {
  id: string;
  fill?: string;
  stroke?: string;
  width?: number;
  d: string;
}

/** Layers from back to front, in the coordinates of the view box. */
export interface Artwork {
  viewBox: string;
  layers: readonly Layer[];
}

/** Add a layer to a drawing. An animated layer passes its bent outline. */
export function paintLayer(graphic: Graphics, layer: Layer, outline = new GraphicsPath(layer.d)): Graphics {
  graphic.path(outline);
  if (layer.fill) graphic.fill(layer.fill);
  if (layer.stroke) graphic.stroke({ color: layer.stroke, width: layer.width ?? 1 });
  return graphic;
}
