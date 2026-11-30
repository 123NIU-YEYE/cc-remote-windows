import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

declare global {
  interface Window {
    ccRemoteHarmonyRecordingHaptic?: () => void;
  }
}

const COARSE_POINTER = "(pointer: coarse)";

function subscribeToPointer(callback: () => void) {
  const query = window.matchMedia(COARSE_POINTER);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/** Touch-first devices hold buttons where a desktop uses keys. */
export function useHoldGesture() {
  return useSyncExternalStore(
    subscribeToPointer,
    () => navigator.userAgent.includes("cc-remote-harmony/") || window.matchMedia(COARSE_POINTER).matches,
    () => false,
  );
}

export function playHoldHaptic() {
  try {
    if (window.ccRemoteHarmonyRecordingHaptic) window.ccRemoteHarmonyRecordingHaptic();
    else navigator.vibrate?.(25);
  } catch { /* Feedback is optional on browsers and devices without vibration. */ }
}

/** Holding the send button this long queues the draft instead of steering. */
export const SEND_HOLD_QUEUE_MS = 1200;
/** A quicker press stays a plain tap and never shows the progress ring. */
export const SEND_HOLD_RING_DELAY_MS = 150;
/** The queued check stays before the emptied button turns into Stop. */
export const SEND_HOLD_CONFIRM_MS = 900;
const SEND_HOLD_MOVE_PX = 10;
const SEND_HOLD_CLICK_MS = 1000;

/**
 * Pointer rules for holding a send button to queue a follow-up.
 *
 * A tracked press ends in exactly one of: a tap (released early), a queue
 * (held long enough) or nothing (moved away or taken by the browser). The
 * caller performs the tap itself on release, because mobile browsers send no
 * click after a long press. Any click the browser still sends for the press
 * is swallowed; after a queue the emptied draft has also turned the button
 * into Stop. Free of timers and the DOM so the rules are unit-testable.
 */
export class SendHoldGesture {
  private pointer: number | null = null;
  private x = 0;
  private y = 0;
  private holding = false;
  private spent = false;
  private swallowUntil = -Infinity;
  private confirmedUntil = -Infinity;

  /** Whether the current press may still queue when the hold elapses. */
  get charging(): boolean {
    return this.pointer !== null && this.holding;
  }

  /** A primary press replaces any earlier one. Only an armed press is
   * tracked; any other keeps the browser's click. Returns whether tracked. */
  press(pointerId: number, x: number, y: number, armed: boolean): boolean {
    this.pointer = armed ? pointerId : null;
    this.x = x;
    this.y = y;
    this.holding = armed;
    this.spent = false;
    this.swallowUntil = -Infinity;
    return armed;
  }

  /** Returns true when moving off the press just cancelled it. */
  move(pointerId: number, x: number, y: number): boolean {
    if (pointerId !== this.pointer || this.spent
        || Math.hypot(x - this.x, y - this.y) <= SEND_HOLD_MOVE_PX) return false;
    this.spent = true;
    this.holding = false;
    return true;
  }

  /** The hold elapsed; returns whether the caller should queue now. */
  fire(): boolean {
    if (!this.charging) return false;
    this.spent = true;
    this.holding = false;
    return true;
  }

  /** The queue accepted the draft; taps on the check must not stop the task. */
  confirm(now: number): void {
    this.confirmedUntil = now + SEND_HOLD_CONFIRM_MS;
  }

  /** Queueing became impossible mid-press, so the release is a plain tap.
   * Returns whether this stopped a charging hold. */
  disarm(): boolean {
    if (!this.charging) return false;
    this.holding = false;
    return true;
  }

  /** Ends the press; returns whether it was a tap the caller should send. */
  release(pointerId: number, now: number): boolean {
    if (pointerId !== this.pointer) return false;
    this.pointer = null;
    this.holding = false;
    this.swallowUntil = now + SEND_HOLD_CLICK_MS;
    return !this.spent;
  }

  /** The browser took the pointer, so the press is neither a tap nor a hold. */
  abort(pointerId: number, now: number): void {
    if (pointerId !== this.pointer) return;
    this.spent = true;
    this.release(pointerId, now);
  }

  /** Whether a click belongs to a finished press and must not act. */
  swallowClick(now: number): boolean {
    const trailing = now < this.swallowUntil;
    this.swallowUntil = -Infinity;
    return trailing || now < this.confirmedUntil;
  }
}

export type SendHoldPhase = "idle" | "charging" | "queued";

/**
 * Hold-to-queue for a touch send button, the touch counterpart of Tab.
 * `queue` submits the current draft in queue mode and returns whether the
 * queue accepted it; `tap` is the button's ordinary action. The latest
 * render's callbacks run. While a press is tracked the hook follows its
 * pointer on the window, so it needs no pointer capture or browser click.
 */
export function useSendHold(armed: boolean, queue: () => boolean, tap: () => void) {
  const [gesture] = useState(() => new SendHoldGesture());
  const [phase, setPhase] = useState<SendHoldPhase>("idle");
  const pressTimers = useRef<number[]>([]);
  const confirmTimer = useRef<number | null>(null);
  const endPress = useRef<(() => void) | null>(null);
  const latest = useRef({ armed, queue, tap });
  latest.current = { armed, queue, tap };

  const stopCharging = useCallback(() => {
    for (const timer of pressTimers.current) window.clearTimeout(timer);
    pressTimers.current = [];
    setPhase(current => current === "charging" ? "idle" : current);
  }, []);
  useEffect(() => () => {
    endPress.current?.();
    for (const timer of pressTimers.current) window.clearTimeout(timer);
    if (confirmTimer.current !== null) window.clearTimeout(confirmTimer.current);
  }, []);
  useEffect(() => {
    if (!armed && gesture.disarm()) stopCharging();
  }, [armed, gesture, stopCharging]);

  const confirmQueued = () => {
    gesture.confirm(performance.now());
    playHoldHaptic();
    setPhase("queued");
    if (confirmTimer.current !== null) window.clearTimeout(confirmTimer.current);
    confirmTimer.current = window.setTimeout(() => {
      confirmTimer.current = null;
      // A new press may already be charging.
      setPhase(current => current === "queued" ? "idle" : current);
    }, SEND_HOLD_CONFIRM_MS);
  };
  const elapse = () => {
    pressTimers.current = [];
    // The render already disarmed this press; its effect has not run yet.
    if (!latest.current.armed) {
      if (gesture.disarm()) setPhase("idle");
      return;
    }
    if (!gesture.fire()) return;
    if (latest.current.queue()) confirmQueued();
    else setPhase("idle");
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    endPress.current?.();
    stopCharging();
    const { pointerId } = event;
    if (!gesture.press(pointerId, event.clientX, event.clientY, latest.current.armed)) return;
    const button = event.currentTarget;
    const onMove = (move: PointerEvent) => {
      if (gesture.move(move.pointerId, move.clientX, move.clientY)) stopCharging();
    };
    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return;
      finish();
      stopCharging();
      if (gesture.release(pointerId, performance.now()) && !button.disabled) latest.current.tap();
    };
    const onCancel = (cancel: PointerEvent) => {
      if (cancel.pointerId !== pointerId) return;
      finish();
      gesture.abort(pointerId, performance.now());
      stopCharging();
    };
    const finish = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      endPress.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    endPress.current = finish;
    pressTimers.current = [
      window.setTimeout(() => setPhase("charging"), SEND_HOLD_RING_DELAY_MS),
      window.setTimeout(elapse, SEND_HOLD_QUEUE_MS),
    ];
  };

  return {
    // A render that disarms a press must not paint its ring before the
    // effect above stops the timers.
    phase: phase === "charging" && !armed ? "idle" as const : phase,
    onPointerDown,
    /** Whether a click belongs to a finished press and must not act. */
    swallowClick: () => gesture.swallowClick(performance.now()),
    /** Queue without holding, for assistive technology. */
    queueNow: () => {
      if (latest.current.armed && latest.current.queue()) confirmQueued();
    },
    // Android opens its long-press menu before the hold elapses.
    onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (latest.current.armed) event.preventDefault();
    },
  };
}
