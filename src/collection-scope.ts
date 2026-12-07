import { Option } from "effect";
import type { SearchScope } from "./search";

/** The library-relative collection name of a vault folder path inside `root`. */
export const collectionOf = (root: string, path: string): Option.Option<string> =>
  path.startsWith(`${root}/`) ? Option.some(path.slice(root.length + 1)) : Option.none();

/**
 * Where collection `name` is after the collection `from` was renamed or moved
 * to `to` (all library-relative): `to` itself, the same descendant under `to`,
 * or none when the move did not touch it.
 */
export const movedCollection = (name: string, from: string, to: string): Option.Option<string> => {
  if (name === from) return Option.some(to);
  if (name.startsWith(`${from}/`)) return Option.some(`${to}${name.slice(from.length)}`);
  return Option.none();
};

/**
 * The collection scope whose folder disappeared between two collection lists.
 * A scope never listed in `previous` (restored or chosen before its folder was
 * indexed) is not treated as vanished.
 */
export const vanishedCollection = (
  scope: SearchScope,
  previous: readonly string[],
  current: readonly string[],
): Option.Option<string> => {
  if (scope.kind !== "collection" || scope.value === undefined) return Option.none();
  const name = scope.value;
  return previous.includes(name) && !current.includes(name) ? Option.some(name) : Option.none();
};

/**
 * The scope that replaces a collection scope whose folder is gone: the nearest
 * parent collection that still exists, else All snippets.
 */
export const survivingScope = (name: string, collections: readonly string[]): SearchScope => {
  const parts = name.split("/");
  for (let count = parts.length - 1; count > 0; count--) {
    const parent = parts.slice(0, count).join("/");
    if (collections.includes(parent)) return { kind: "collection", value: parent };
  }
  return { kind: "all" };
};
