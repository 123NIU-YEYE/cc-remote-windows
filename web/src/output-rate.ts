import type { Turn } from "./domain/conversation";
import { usageForTurn, type TurnUsageReadings } from "./turn-usage.ts";

/** End-to-end turn average, including tools and waits, not decoder throughput.
 * Both the count and the duration belong to the same turn; never time receipt
 * of a replay batch or estimate tokens from text length. */
export function outputRateForTurn(turn: Turn, readings: TurnUsageReadings | undefined,
  now: number): number | null {
  const output = usageForTurn(turn, readings)?.output_tokens;
  if (output == null || !Number.isSafeInteger(output) || output < 0) return null;
  const duration = turn.done ? turn.durationMs
    : turn.ts != null && Number.isFinite(turn.ts) ? now - turn.ts : undefined;
  if (duration == null || !Number.isFinite(duration) || duration <= 0) return null;
  const rate = output / (duration / 1000);
  return Number.isFinite(rate) ? rate : null;
}
