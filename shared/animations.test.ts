import { test } from "node:test";
import assert from "node:assert/strict";
import { newStep, stateAt, tapGroups, tapTime, validateAnimations, type AnimStep } from "./animations.ts";

const steps: AnimStep[] = [
  { ...newStep("zoom", "main", 10, "z"), dur: 5 },
  { ...newStep("pulse", "main", 12, "p") },
  { ...newStep("arrow", "main", 12, "a"), dur: 2 },
  { ...newStep("fade", "main", 20, "f") },
];

test("nothing shows before the first step", () => {
  const s = stateAt(steps, 9.9);
  assert.equal(s.visible.length, 0);
  assert.equal(s.zoom, null);
});

test("steps appear at their start time and leave after their duration", () => {
  assert.equal(stateAt(steps, 10).zoom?.id, "z");
  assert.deepEqual(stateAt(steps, 12.5).visible.map((s) => s.id), ["a", "p"]);
  assert.deepEqual(stateAt(steps, 14).visible.map((s) => s.id), ["p"]);
  assert.equal(stateAt(steps, 15).zoom, null);
  assert.deepEqual(stateAt(steps, 25).visible.map((s) => s.id), ["p", "f"]);
});

test("seeking backwards removes later steps", () => {
  assert.deepEqual(stateAt(steps, 11).visible, []);
});

test("steps that start together are one tap", () => {
  assert.deepEqual(tapGroups(steps), [10, 12, 20]);
  assert.equal(tapTime(steps, 0), -Infinity);
  assert.equal(tapTime(steps, 2), 12);
  assert.equal(tapTime(steps, 99), 20);
});

test("validation cleans and sorts steps", () => {
  const r = validateAnimations([
    { ...newStep("pulse", "reveal", 30, "b"), x: 1.4, r: 0.9, label: "Tophus" },
    { ...newStep("fade", "main", 5, "a"), w: 0.9, x: 0.5, color: "pink" },
  ]);
  assert.ok("steps" in r);
  assert.deepEqual(r.steps.map((s) => s.id), ["a", "b"]);
  assert.equal(r.steps[1].x, 1);
  assert.equal(r.steps[1].r, 0.5);
  assert.equal(r.steps[0].w, 0.5);
  assert.equal(r.steps[0].color, undefined);
});

test("validation rejects bad steps", () => {
  assert.ok("error" in validateAnimations([{ id: "x", kind: "spin", at: 1, x: 0, y: 0 }]));
  assert.ok("error" in validateAnimations([{ ...newStep("pulse", "main", 1, "x"), at: -1 }]));
  assert.ok("error" in validateAnimations([newStep("pulse", "main", 1, "x"), newStep("pulse", "main", 2, "x")]));
  assert.ok("error" in validateAnimations({}));
});
