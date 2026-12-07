// Where a navigation key moves the cursor in a list of `count` rows, from the
// row at `position`; `page` is how many rows fit in the viewport. None for keys
// that do not navigate, for an empty list, and when the cursor would not move.
import { Option } from "effect";

export const listKeyTarget = (
  key: string,
  position: number,
  count: number,
  page: number,
): Option.Option<number> => {
  if (count <= 0) return Option.none();
  const last = count - 1;
  const step = Math.max(1, page);
  const target =
    key === "ArrowDown"
      ? position + 1
      : key === "ArrowUp"
        ? position - 1
        : key === "PageDown"
          ? position + step
          : key === "PageUp"
            ? position - step
            : key === "Home"
              ? 0
              : key === "End"
                ? last
                : undefined;
  if (target === undefined) return Option.none();
  // Arrows stop at the ends; a page jump lands on the end it would pass.
  const paging = key === "PageDown" || key === "PageUp";
  if (!paging && (target < 0 || target > last)) return Option.none();
  const clamped = Math.min(last, Math.max(0, target));
  return clamped === position ? Option.none() : Option.some(clamped);
};
