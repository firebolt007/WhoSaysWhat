import { thumbnailOf } from "../avatar/picture";
import { drawChibi } from "./draw";
import type { ChibiLook } from "./id";

// Pictures of the chibi for page elements (thumbnails, the card's tile),
// drawn in the renderer every model picture shares. Nothing is saved; a
// picture can always be drawn again.

export async function chibiPicture(look: ChibiLook): Promise<string> {
  const parts = drawChibi(look);
  try {
    return await thumbnailOf(parts.view);
  } finally {
    parts.view.destroy({ children: true });
  }
}
