import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeHotspot, gradeMcq, gradeScale, publicData, validateQuestionData } from "./grading.ts";

const two = { aspect: 0.75, targets: [ { id: "a", x: 0.2, y: 0.5, r: 0.05 }, { id: "b", x: 0.8, y: 0.5, r: 0.05 } ] };

test("hotspot: both lesions found is correct", () => {
  const r = gradeHotspot(two, { clicks: [{ x: 0.21, y: 0.51 }, { x: 0.79, y: 0.5 }] });
  assert.equal(r.correct, true);
  assert.deepEqual(r.clickHits, ["a", "b"]);
});

test("hotspot: two clicks on the same lesion count once", () => {
  const r = gradeHotspot(two, { clicks: [{ x: 0.2, y: 0.5 }, { x: 0.21, y: 0.5 }] });
  assert.equal(r.correct, false);
  assert.deepEqual(r.hitTargets, ["a"]);
});

test("hotspot: aspect ratio keeps circles round", () => {
  // 0.05 of width = 0.0667 of height when aspect is 0.75; y offset 0.06 is inside, 0.07 outside
  assert.equal(gradeHotspot({ ...two, required: 1 }, { clicks: [{ x: 0.2, y: 0.56 }] }).correct, true);
  assert.equal(gradeHotspot({ ...two, required: 1 }, { clicks: [{ x: 0.2, y: 0.57 }] }).correct, false);
});

test("hotspot: extra clicks beyond maxClicks are ignored", () => {
  const r = gradeHotspot(two, { clicks: [{ x: 0, y: 0 }, { x: 0.1, y: 0.1 }, { x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 }] });
  assert.equal(r.correct, false);
});

test("hotspot: required subset", () => {
  const d = { ...two, required: 1, maxClicks: 1 };
  assert.equal(gradeHotspot(d, { clicks: [{ x: 0.8, y: 0.5 }] }).correct, true);
  assert.deepEqual(publicData("hotspot", d), { aspect: 0.75, required: 1, maxClicks: 1, targetCount: 2 });
});

test("mcq single and multiple", () => {
  const d = { options: [{ id: "a", text: "A" }, { id: "b", text: "B" }, { id: "c", text: "C" }], correct: ["b"] };
  assert.equal(gradeMcq(d, { selected: ["b"] }).correct, true);
  assert.equal(gradeMcq(d, { selected: ["a"] }).correct, false);
  const m = { ...d, correct: ["a", "c"] };
  assert.equal(gradeMcq(m, { selected: ["c", "a"] }).correct, true);
  assert.equal(gradeMcq(m, { selected: ["a"] }).correct, false);
  assert.equal(gradeMcq(m, undefined).correct, false);
  assert.equal("correct" in publicData("mcq", m), false);
});

test("scale with tolerance", () => {
  const d = { min: 1, max: 10, correct: 3, tolerance: 1 };
  assert.equal(gradeScale(d, { value: 4 }).correct, true);
  assert.equal(gradeScale(d, { value: 5 }).correct, false);
  assert.equal(gradeScale({ ...d, tolerance: 0 }, { value: 3 }).correct, true);
  assert.equal("correct" in publicData("scale", d), false);
});

test("validation", () => {
  assert.equal(validateQuestionData("mcq", { options: [{ id: "a" }], correct: ["a"] }), "Add at least two options");
  assert.equal(validateQuestionData("hotspot", { targets: [], aspect: 1 }), "Draw at least one lesion circle");
  assert.equal(validateQuestionData("scale", { min: 1, max: 10, correct: 11 }), "Correct value must be within the scale");
  assert.equal(validateQuestionData("scale", { min: 1, max: 10, correct: 5 }), null);
});
