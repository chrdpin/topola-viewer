/** Below this width (in CSS pixels), the screen is a phone's. */
const SMALL_SCREEN_WIDTH = 1024;

/** Whether the app is shown on a phone-sized screen. */
export function isSmallScreen(): boolean {
  return (
    typeof window !== 'undefined' && window.innerWidth < SMALL_SCREEN_WIDTH
  );
}

/**
 * Zoom of the charts when they open on a phone: a couple fits the width of
 * the screen, and the texts can still be read.
 */
export const SMALL_SCREEN_SCALE = 0.6;
