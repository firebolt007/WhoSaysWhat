import { thumbnailOf } from "../avatar/picture";
import { drawChibi, drawStack } from "./draw";
import type { ChibiDesign } from "./id";

// Pictures of the chibi for page elements (thumbnails, the card's tile),
// drawn in the renderer every model picture shares. Nothing is saved; a
// picture can always be drawn again.

export async function chibiPicture(look: ChibiDesign): Promise<string> {
  const parts = "members" in look ? drawStack(look.members) : drawChibi(look);
  try {
    return await thumbnailOf(parts.view);
  } finally {
    parts.view.destroy({ children: true });
  }
}
