import type { BrowserInfo, PipCode } from 'pipthrough'

// What the visitor can change when 「透明」 falls back to the solid
// background (doc/FLOATING.md): help written for their browser and OS, from
// PipThrough's `browserInfo()`. Messages only: `support()` and the check
// decide what runs. Pure, so tests can pass any browser.

/** The Chrome version the flags below were seen to work in (PipThrough's README, "macOS"). */
export const FLAGS_TESTED_IN = 159

/** A hint for this stop to transparency in this browser, or none. */
export function transparencyHint(
  reason: PipCode,
  info: BrowserInfo,
): string | undefined {
  // Chrome and Edge record the floating window too, unless their flags change.
  if (reason !== 'NOT_HIDDEN' || (info.browser !== 'chrome' && info.browser !== 'edge' ) )
    return undefined
  const browser_info =
    info.browser === 'chrome' 
      ? `把「Use ScreenCaptureKit picker for stream selection」设为 Disabled，`
      : ``
  return [
    // The version only when the browser tells it.
    info.version === undefined ? '' : `你的版本是${info.version}：`,
    `在地址栏输入 ${info.browser}://flags，`,
    '把「Exclude Picture-in-Picture windows from screen capture」设为 Enabled，',
    browser_info,
    `完全退出 ${info.browser} 再打开。`,
  ].join('')
}
