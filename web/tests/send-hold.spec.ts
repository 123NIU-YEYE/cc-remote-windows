import { expect, test, type Locator, type Page } from "@playwright/test";

async function touch(page: Page, button: Locator, browserName: string) {
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  if (!box) throw new Error("Send button is missing");
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  if (browserName === "chromium") {
    const session = await page.context().newCDPSession(page);
    const dispatch = (type: "touchStart" | "touchEnd" | "touchCancel" | "touchMove", dx = 0) =>
      session.send("Input.dispatchTouchEvent", {
        type, touchPoints: type === "touchStart" || type === "touchMove" ? [{ x: x + dx, y }] : [],
      });
    return {
      press: () => dispatch("touchStart"),
      move: () => dispatch("touchMove", 24),
      release: () => dispatch("touchEnd"),
      cancel: () => dispatch("touchCancel"),
      dispose: () => session.detach(),
    };
  }
  const dispatch = (type: string, dx = 0) => button.dispatchEvent(type, {
    pointerId: 1, pointerType: "touch", isPrimary: true, button: 0,
    clientX: x + dx, clientY: y, bubbles: true,
  });
  return {
    press: () => dispatch("pointerdown"),
    move: () => dispatch("pointermove", 24),
    release: () => dispatch("pointerup"),
    cancel: () => dispatch("pointercancel"),
    dispose: async () => {},
  };
}

for (const surface of ["code", "work", "side"]) {
  test(`touch hold queues once in ${surface}`, async ({ page, browserName, hasTouch }) => {
    await page.goto(`/tests/send-hold.html?${surface}=1`);
    const send = page.locator(".sendbtn, .btw-send");
    const input = page.locator("textarea");
    const events = page.getByTestId("events");
    await input.fill("after this task");
    if (!hasTouch) {
      await expect(send).not.toHaveClass(/send-hold/);
      await send.click();
      await expect(events).toHaveText('[{"kind":"steer","prompt":"after this task"}]');
      return;
    }
    await expect(send).toHaveAttribute("aria-description", "长按加入队列");
    const finger = await touch(page, send, browserName);
    try {
      await finger.press();
      await expect(page.locator(".send-hold-ring")).toBeVisible();
      await expect(events).toHaveText('[{"kind":"queue","prompt":"after this task"}]');
      await expect(input).toHaveValue("");
      await finger.release();
      await expect(send).toHaveAttribute("aria-label", "停止");
      await expect(events).toHaveText('[{"kind":"queue","prompt":"after this task"}]');

      await input.fill("clarify");
      const tap = await touch(page, send, browserName);
      try {
        await tap.press();
        await tap.release();
      } finally {
        await tap.dispose();
      }
      await expect(events).toContainText('{"kind":"steer","prompt":"clarify"}');

      const before = await events.textContent();
      await input.fill("keep this draft");
      const cancel = await touch(page, send, browserName);
      try {
        await cancel.press();
        await expect(page.locator(".send-hold-ring")).toBeVisible();
        await cancel.move();
        await cancel.release();
        await cancel.press();
        await expect(page.locator(".send-hold-ring")).toBeVisible();
        await cancel.cancel();
      } finally {
        await cancel.dispose();
      }
      await expect(input).toHaveValue("keep this draft");
      await expect(events).toHaveText(before!);
    } finally {
      await finger.dispose();
    }
  });
}

test("touch hold leaves a draft intact when the queue is full", async ({ page, browserName, hasTouch }) => {
  test.skip(!hasTouch, "Touch queue behavior");
  await page.goto("/tests/send-hold.html?full=1");
  const input = page.locator("textarea");
  await input.fill("try later");
  const finger = await touch(page, page.locator(".sendbtn"), browserName);
  try {
    await finger.press();
    await expect(page.getByText("排队已满", { exact: false })).toBeVisible();
    await finger.release();
    await expect(input).toHaveValue("try later");
    await expect(page.getByTestId("events")).toHaveText("[]");
  } finally {
    await finger.dispose();
  }
});

test("touch hold is cancelled when the draft changes", async ({ page, browserName, hasTouch }) => {
  test.skip(!hasTouch, "Touch queue behavior");
  await page.goto("/tests/send-hold.html");
  const input = page.locator("textarea");
  await input.fill("first draft");
  const finger = await touch(page, page.locator(".sendbtn"), browserName);
  try {
    await finger.press();
    await expect(page.locator(".send-hold-ring")).toBeVisible();
    await page.getByTestId("switch-draft").dispatchEvent("click");
    await expect(page.locator(".send-hold-ring")).toHaveCount(0);
    await input.fill("second draft");
    await finger.release();
    await expect(input).toHaveValue("second draft");
    await expect(page.getByTestId("events")).toHaveText("[]");
  } finally {
    await finger.dispose();
  }
});
