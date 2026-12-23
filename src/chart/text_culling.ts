/**
 * Draws only the texts that can be read on screen.
 *
 * Texts are what makes a big tree slow to move: thousands of names and
 * dates drawn again at each step. The texts of the boxes off screen are
 * hidden, and all texts are hidden when the tree is so far away that they
 * could not be read anyway. The boxes and lines are always drawn.
 */

/** A rectangle, in the chart's own coordinates. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Below this zoom, texts are a few pixels high: no one can read them. */
export const FAR_SCALE = 0.25;

/** Class of a box whose texts are hidden, as it is off screen. */
const OFF_CLASS = 'text-off';
/** Class of the chart when it is too far away for its texts to be read. */
const FAR_CLASS = 'chart-far';

/**
 * Hides the texts of the boxes outside the view, and all texts when zoomed
 * out below FAR_SCALE.
 *
 * @param root the element that gets the "far" class
 * @param boxes every box with its place in the chart
 * @param view the part of the chart on screen, in the chart's coordinates
 * @param scale the zoom
 */
export function cullTexts(
  root: Element,
  boxes: Iterable<[Element, Box]>,
  view: Box,
  scale: number,
) {
  const far = scale < FAR_SCALE;
  setClass(root, FAR_CLASS, far);
  if (far) {
    return;
  }
  // Half a screen around the view, so that texts are there before they come
  // into view.
  const marginX = view.width / 2;
  const marginY = view.height / 2;
  const left = view.x - marginX;
  const right = view.x + view.width + marginX;
  const top = view.y - marginY;
  const bottom = view.y + view.height + marginY;
  for (const [element, box] of boxes) {
    const visible =
      box.x < right &&
      box.x + box.width > left &&
      box.y < bottom &&
      box.y + box.height > top;
    setClass(element, OFF_CLASS, !visible);
  }
}

/** Shows every text again, e.g. before the chart is exported. */
export function revealAllTexts(root: ParentNode) {
  root
    .querySelectorAll(`.${OFF_CLASS}, .${FAR_CLASS}`)
    .forEach((element) => element.classList.remove(OFF_CLASS, FAR_CLASS));
  if (root instanceof Element) {
    root.classList.remove(OFF_CLASS, FAR_CLASS);
  }
}

/** Changes the class only if needed: a change costs a new drawing. */
function setClass(element: Element, name: string, on: boolean) {
  if (element.classList.contains(name) !== on) {
    element.classList.toggle(name, on);
  }
}

/** Calls the function at most once per frame. */
export function oncePerFrame(callback: () => void): () => void {
  let frame = 0;
  return () => {
    if (frame) {
      return;
    }
    frame = requestAnimationFrame(() => {
      frame = 0;
      callback();
    });
  };
}
