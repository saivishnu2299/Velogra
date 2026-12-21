import { test } from "node:test";
import assert from "node:assert/strict";
import {
  featuredStarters,
  findStarters,
  nextFeaturedOffset,
} from "../app/studio/featured-starters";
import { templates } from "../app/studio/templates";

test("featured rotation shows four unique examples and reaches every example", () => {
  let offset = 0;
  const seen = new Set<string>();
  for (let page = 0; page < templates.length; page++) {
    const group = featuredStarters(offset);
    assert.equal(group.length, 4);
    assert.equal(new Set(group.map((t) => t.id)).size, 4);
    for (const template of group) {
      assert.notEqual(template.id, "blank");
      seen.add(template.id);
    }
    const next = nextFeaturedOffset(offset);
    assert.equal(
      group.filter((t) => featuredStarters(next).some((n) => n.id === t.id))
        .length,
      0,
    );
    offset = next;
  }
  assert.equal(seen.size, templates.length - 1);
});
test("invalid saved rotation offsets recover safely", () => {
  for (const offset of [NaN, Infinity, -2, 1.5]) {
    assert.deepEqual(featuredStarters(offset), featuredStarters(0));
    assert.equal(nextFeaturedOffset(offset), 4);
  }
});

test("starter search combines keywords, tool names and categories without losing items on rotation", () => {
  const ids = (text: string, category = "") =>
    findStarters(text, category, 0).map((t) => t.id);
  assert.deepEqual(ids("  MATTER.js gravity "), ["gravity"]);
  assert.deepEqual(ids("liquid", "SHADERS"), ["liquid"]);
  assert.deepEqual(ids("liquid", "DRAWING"), []);
  assert.deepEqual(ids("solar", "GENERATIVE"), ["solar"]);
  const rotated = findStarters("", "", 4);
  assert.deepEqual(rotated.slice(0, 4), featuredStarters(4));
  assert.equal(rotated.length, templates.length);
  assert.equal(new Set(rotated).size, templates.length);
});
