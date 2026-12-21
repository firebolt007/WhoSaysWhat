import { autoDetectRenderer, type Renderer } from "pixi.js";
import { drawChibi, RIG } from "./draw";
import type { ChibiLook } from "./id";

// Pictures of the chibi for page elements (thumbnails, the card's tile):
// drawn once per look in one small hidden renderer and exported as an image.
// Nothing is saved; a picture can always be drawn again.

const SIZE = 128;
let renderer: Promise<Renderer> | undefined;

export async function chibiPicture(look: ChibiLook): Promise<string> {
  const target = await (renderer ??= autoDetectRenderer({
    width: SIZE,
    height: SIZE,
    backgroundAlpha: 0,
    preference: "webgl",
  }).catch((error) => {
    renderer = undefined;
    throw error;
  }));
  const parts = drawChibi(look);
  try {
    return await target.extract.base64({
      target: parts.view,
      resolution: SIZE / Math.max(RIG.width, RIG.height),
    });
  } finally {
    parts.view.destroy({ children: true });
  }
}
