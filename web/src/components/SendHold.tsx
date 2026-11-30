import { SEND_HOLD_QUEUE_MS, SEND_HOLD_RING_DELAY_MS, type SendHoldPhase } from "../touch-hold";

/** Drawn around the send button once a press outlasts a tap; it closes as
 * the hold queues the draft. */
export function SendHoldRing() {
  return <svg className="send-hold-ring" viewBox="0 0 48 48" aria-hidden="true">
    <circle className="send-hold-track" cx="24" cy="24" r="22" />
    <circle className="send-hold-fill" cx="24" cy="24" r="22"
      style={{ animationDuration: `${SEND_HOLD_QUEUE_MS - SEND_HOLD_RING_DELAY_MS}ms` }} />
  </svg>;
}

/** The finger covers the ring, so the composer also says what the hold does. */
export function SendHoldStatus({ phase, className }: { phase: SendHoldPhase; className: string }) {
  return <div className={className} role="status">
    {phase === "queued" ? "已加入队列" : "继续按住，加入队列"}
  </div>;
}
