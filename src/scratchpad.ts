/** Windows shorter than this start with the scratchpad collapsed. */
export const SHORT_WINDOW_HEIGHT = 520;

/** Whether a window of this inner height counts as short (0 means not measured yet). */
export const isShortWindow = (height: number): boolean =>
  height > 0 && height < SHORT_WINDOW_HEIGHT;

/**
 * Whether the scratchpad is shown. `open` is the remembered preference and
 * `chosen` says the user toggled it during this session: their choice always
 * wins. Until then a short window collapses the pad without changing the
 * preference, so it returns when the window grows.
 */
export const scratchpadShown = (state: {
  open: boolean;
  chosen: boolean;
  short: boolean;
}): boolean => (state.chosen ? state.open : state.open && !state.short);
