import {useCallback, useEffect, useRef, useState} from 'react';
import {IndiInfo} from '../util/gedcom_util';

/**
 * Remembers the persons chosen one after another (by a click or in the
 * search box), so that the "Back" button can return to the previous one.
 */
export function useSelectionHistory(
  selection: IndiInfo | undefined,
  onSelection: (selection: IndiInfo) => void,
) {
  const [previous, setPrevious] = useState<IndiInfo[]>([]);
  const shown = useRef<IndiInfo | undefined>(undefined);
  /** Set while going back, so that the step back is not remembered. */
  const goingBackTo = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!selection) {
      return;
    }
    const last = shown.current;
    shown.current = selection;
    if (!last || last.id === selection.id) {
      return;
    }
    if (goingBackTo.current === selection.id) {
      goingBackTo.current = undefined;
      return;
    }
    setPrevious((list) => [...list, last].slice(-50));
  }, [selection?.id]);

  const goBack = useCallback(() => {
    const target = previous[previous.length - 1];
    if (!target) {
      return;
    }
    setPrevious((list) => list.slice(0, -1));
    goingBackTo.current = target.id;
    onSelection(target);
  }, [previous, onSelection]);

  return {canGoBack: previous.length > 0, goBack};
}
