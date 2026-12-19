// @vitest-environment node
// Hegel property tests for collection paths. Node environment: see tags.property.test.ts.
import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { Option } from "effect";
import { expect, test } from "vitest";
import { collectionOf, movedCollection, survivingScope } from "../src/collection-scope";

// Collection names are `/`-joined folder names. A small alphabet makes shared
// prefixes ("a" and "ab") and nested names common.
const segment = gs.text({ alphabet: "ab é", minSize: 1, maxSize: 3 });
const names = gs.arrays(segment, { minSize: 1, maxSize: 4 }).map((parts) => parts.join("/"));

test("a folder inside the library root is the collection under it", () =>
  hegel.test((tc) => {
    const root = tc.draw(names);
    const name = tc.draw(names);
    expect(collectionOf(root, `${root}/${name}`)).toEqual(Option.some(name));
    expect(Option.isNone(collectionOf(root, root))).toBe(true);
  }));

test("moving a collection back returns every collection it moved", () =>
  hegel.test((tc) => {
    const name = tc.draw(names);
    const from = tc.draw(names);
    const to = tc.draw(names);
    const moved = movedCollection(name, from, to);
    const touched = name === from || name.startsWith(`${from}/`);
    expect(Option.isSome(moved)).toBe(touched);
    if (Option.isSome(moved))
      expect(movedCollection(moved.value, to, from)).toEqual(Option.some(name));
  }));

test("a vanished collection falls back to its nearest surviving parent", () =>
  hegel.test((tc) => {
    const name = tc.draw(names);
    const collections = tc.draw(gs.arrays(names, { maxSize: 6 }));
    const scope = survivingScope(name, collections);
    const parts = name.split("/");
    const parents = parts
      .slice(1)
      .map((_, index) => parts.slice(0, parts.length - 1 - index).join("/"));
    const nearest = parents.find((parent) => collections.includes(parent));
    expect(scope).toEqual(
      nearest === undefined ? { kind: "all" } : { kind: "collection", value: nearest },
    );
  }));
