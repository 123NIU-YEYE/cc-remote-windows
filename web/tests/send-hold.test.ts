import assert from "node:assert/strict";
import { canQueueSubmit, shouldQueueOnTab } from "../src/composer-submit.ts";
import { SendHoldGesture } from "../src/touch-hold.ts";

const plainTab = {
  key: "Tab", shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, repeat: false,
};
assert.equal(canQueueSubmit("running", true), true);
assert.equal(canQueueSubmit("running", false), false,
  "an empty draft keeps the button as Stop, never a queue");
assert.equal(shouldQueueOnTab(plainTab, "running", true), true);
assert.equal(shouldQueueOnTab({ ...plainTab, shiftKey: true }, "running", true), false);
for (const state of ["idle", "interrupting", "draining"] as const) {
  assert.equal(canQueueSubmit(state, true), false,
    "only a running task queues; settling input replaces the pending follow-up");
  assert.equal(shouldQueueOnTab(plainTab, state, true), false,
    "Tab and the touch hold share one queue rule");
}

// Holding the touch send button queues once; releasing early is a tap.
const hold = new SendHoldGesture();
assert.equal(hold.press(1, 10, 10, false), false, "an unarmed press keeps the browser's click");
assert.equal(hold.fire(), false);
assert.equal(hold.release(1, 0), false);
assert.equal(hold.swallowClick(1), false);

assert.equal(hold.press(1, 10, 10, true), true);
assert.equal(hold.move(1, 17, 17), false, "finger jitter within 10px keeps charging");
assert.equal(hold.release(1, 100), true, "releasing before the hold elapses is a tap");
assert.equal(hold.fire(), false, "a released press never queues");
assert.equal(hold.swallowClick(101), true,
  "the browser's own click for the tap must not send a second time");
assert.equal(hold.swallowClick(102), false, "only that one click is swallowed");

hold.press(2, 10, 10, true);
assert.equal(hold.fire(), true);
assert.equal(hold.fire(), false, "one hold queues one draft");
hold.confirm(1_000);
assert.equal(hold.move(2, 80, 80), false, "a queued hold cannot be cancelled afterwards");
assert.equal(hold.release(2, 1_300), false, "releasing a queued hold does not also send");
assert.equal(hold.swallowClick(1_301), true,
  "the click after a queued hold must not stop the task through the emptied button");
assert.equal(hold.swallowClick(1_850), true, "taps on the queued check do nothing");
assert.equal(hold.swallowClick(1_950), false, "after the check the button acts again");

hold.press(3, 10, 10, true);
assert.equal(hold.move(3, 30, 10), true, "moving off the button cancels the press");
assert.equal(hold.fire(), false);
assert.equal(hold.release(3, 3_000), false, "a cancelled press sends nothing on release");
assert.equal(hold.swallowClick(3_001), true);

hold.press(4, 10, 10, true);
hold.abort(4, 4_000);
assert.equal(hold.fire(), false);
assert.equal(hold.release(4, 4_001), false);
assert.equal(hold.swallowClick(4_002), true, "a browser-cancelled press is not a tap");

hold.press(5, 10, 10, true);
assert.equal(hold.disarm(), true);
assert.equal(hold.charging, false);
assert.equal(hold.fire(), false, "a press stops charging once queueing becomes impossible");
assert.equal(hold.release(5, 5_000), true, "and its release is an ordinary tap");

hold.press(6, 10, 10, true);
hold.fire();
hold.release(6, 6_000);
hold.press(7, 10, 10, false);
assert.equal(hold.swallowClick(6_200), false,
  "a new press owns the next click even if the hold's click never arrived");

hold.press(8, 10, 10, true);
hold.press(9, 10, 10, true);
assert.equal(hold.release(8, 7_000), false, "a vanished pointer cannot end a new press");
assert.equal(hold.charging, true);

console.log("touch send hold queueing tests passed");
