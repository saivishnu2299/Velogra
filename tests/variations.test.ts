import { test } from "node:test";
import assert from "node:assert/strict";
import { cloneProject, DEFAULT_PARAMS } from "../app/studio/projects";
import { makeProject } from "../app/studio/templates";
import { solarWeave } from "../app/studio/solar-weave";
import { importProjectZIP, projectZIP } from "../app/studio/project-archive";
import {
  MAX_VARIATIONS,
  readVariations,
  sameSettings,
  shuffleSettings,
} from "../app/studio/variations";

test("a copy and ZIP preserve independently editable variations", async () => {
  const project = makeProject(solarWeave);
  assert.equal(project.params.hue, 15);
  project.variations = [
    { ...project.params },
    { hue: 360, density: 12, speed: 0 },
  ];
  const copy = cloneProject(project);
  copy.variations![0].hue = 90;
  assert.equal(project.variations[0].hue, 15);
  const opened = await importProjectZIP(
    new File([projectZIP(project)], "Weave.zip"),
  );
  assert.deepEqual(opened.variations, project.variations);
  assert.equal(opened.template, "solar");
  assert.equal(opened.params.hue, 15);
});

test("import rejects malformed variations, clamps ranges, deduplicates and limits valid presets", () => {
  assert.deepEqual(readVariations(undefined), []);
  const list = readVariations([
    null,
    {},
    { ...DEFAULT_PARAMS, hue: "80" },
    { ...DEFAULT_PARAMS, speed: NaN },
    { hue: -5, density: 900, speed: -4, ignored: 1 },
    { hue: 0, density: 120, speed: 0 },
    ...Array.from({ length: 20 }, (_, i) => ({ ...DEFAULT_PARAMS, hue: i })),
  ]);
  assert.equal(list.length, MAX_VARIATIONS);
  assert.deepEqual(list[0], { hue: 0, density: 120, speed: 0 });
  assert.deepEqual(list[1], { ...DEFAULT_PARAMS, hue: 0 });
});

test("shuffle changes the hue, respects control bounds and preserves hidden motion", () => {
  for (let hue = 0; hue <= 360; hue++) {
    const current = { ...DEFAULT_PARAMS, hue };
    for (const motion of [true, false]) {
      const next = shuffleSettings(current, motion);
      assert.ok(!sameSettings(current, next));
      assert.ok(next.hue >= 0 && next.hue < 360);
      assert.ok(next.density >= 12 && next.density <= 120);
      assert.ok(next.speed > 0 && next.speed <= 100);
      if (!motion) assert.equal(next.speed, current.speed);
    }
  }
});
