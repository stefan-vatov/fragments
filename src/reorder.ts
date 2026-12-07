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
