import {
  AvatarRegistry,
  live2dAdapter,
  pngtuberAdapter,
} from 'untitled-pixi-live2d-engine/avatar'
import { chibiAdapter } from '../chibi/adapter'
import { imageAdapter } from '../image/adapter'

// The engine's Live2D and PNGTuber formats; the site's image format in place
// of the engine's (its expressions are the owner's states, image/adapter.ts);
// and the chibi drawn by the site's code. In the engine registry's order.
export const avatarFormats = new AvatarRegistry()
  .register(live2dAdapter)
  .register(pngtuberAdapter)
  .register(imageAdapter)
  .register(chibiAdapter)
