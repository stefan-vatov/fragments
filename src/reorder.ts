// How far each rendered row moved when the list reordered under it: for every
// path shown both before and after, the number of rows from its new place
// back to its old one (positive: it came from further down). Rows that kept
// their place, and rows shown on one side only, are left out.
export const reorderOffsets = (
  before: ReadonlyMap<string, number>,
  after: ReadonlyArray<readonly [string, number]>,
): Array<[string, number]> =>
  after.flatMap(([path, position]): Array<[string, number]> => {
    const previous = before.get(path);
    return previous === undefined || previous === position ? [] : [[path, previous - position]];
  });

// The vertical offset in a computed `transform` ("none", a 2D `matrix()` or a
// `matrix3d()`), so a row caught mid-glide can start its next glide from where
// it is drawn rather than from its old slot.
export const translateYOf = (transform: string): number => {
  const values = /^matrix(3d)?\(([^)]*)\)$/.exec(transform.trim());
  if (!values) return 0;
  const numbers = (values[2] ?? "").split(",").map(Number);
  const y = values[1] ? numbers[13] : numbers[5];
  return y !== undefined && Number.isFinite(y) ? y : 0;
};
