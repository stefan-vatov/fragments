import { useCallback, useEffect, useRef, useState } from "react";

/** A lazily resolved focus candidate: the element may only exist after a render. */
export type FocusTarget = () => HTMLElement | null | undefined;

// Chromium's FocusOptions.focusVisible (not yet in TypeScript's DOM types):
// a moved focus shows its ring even when a pointer started the action.
const visibleFocus: FocusOptions & { focusVisible: boolean } = { focusVisible: true };

// Keyboard focus must not fall to <body> when the control holding it closes or
// unmounts (a dialog React already removed, a tag field that unmounts on
// commit). Focus the first candidate that is still in the document and can
// take focus; a hidden pane's control refuses it, so the next one is tried.
// Focus moved for the user is drawn with its ring, so a mouse user who
// created a collection sees where focus went.
export const focusFirst = (...targets: FocusTarget[]): boolean => {
  for (const target of targets) {
    const element = target();
    if (!element?.isConnected) continue;
    element.focus(visibleFocus);
    if (element.ownerDocument.activeElement === element) return true;
  }
  return false;
};

// Whether focus has nowhere useful to be: nothing, or the document body after
// the focused control left the DOM.
export const focusLost = (doc: Document): boolean =>
  !doc.activeElement || doc.activeElement === doc.body;

/**
 * Focus a target after the render the current action triggers, for controls
 * whose replacement only exists once that render commits.
 */
export function useFocusAfterRender(): (...targets: FocusTarget[]) => void {
  const queued = useRef<FocusTarget[] | null>(null);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    const targets = queued.current;
    if (!targets) return;
    queued.current = null;
    focusFirst(...targets);
  }, [request]);
  return useCallback((...targets: FocusTarget[]) => {
    queued.current = targets;
    setRequest((current) => current + 1);
  }, []);
}

/**
 * Controls that remove themselves when used (a conflict's "Load file version",
 * the scratchpad's "Reload from disk") take keyboard focus with them. When
 * `shown` turns false and focus fell to <body>, focus the targets once `ready`
 * holds (a field may stay disabled while the reload finishes).
 */
export function useFocusWhenRemoved(
  doc: () => Document | undefined,
  shown: boolean,
  ready: boolean,
  ...targets: FocusTarget[]
): void {
  const wasShown = useRef(shown);
  const owed = useRef(false);
  useEffect(() => {
    const current = doc();
    if (wasShown.current && !shown && current && focusLost(current)) owed.current = true;
    wasShown.current = shown;
    if (!owed.current || !ready) return;
    owed.current = false;
    if (current && focusLost(current)) focusFirst(...targets);
  });
}
