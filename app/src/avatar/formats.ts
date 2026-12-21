import { createAvatarRegistry } from 'untitled-pixi-live2d-engine/avatar'
import { chibiAdapter } from '../chibi/adapter'

// The engine's formats, plus the chibi drawn by the site's code.
export const avatarFormats = createAvatarRegistry().register(chibiAdapter)
