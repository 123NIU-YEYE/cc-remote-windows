import { useEffect, useState } from "react";
import type { Turn } from "../domain/conversation";
import { outputRateForTurn } from "../output-rate";
import type { TurnUsageReadings } from "../turn-usage";

export function OutputRate({ turns, readings }: {
  turns: Turn[]; readings: TurnUsageReadings | undefined;
}) {
  const turn = turns.at(-1);
  const turnId = turn?.id;
  const active = !!turn && !turn.done;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [turnId, active]);
  const rate = turn ? outputRateForTurn(turn, readings, Math.max(now, Date.now())) : null;
  const label = rate == null ? "均速 — tokens/s" : `均速 ${rate.toFixed(1)} tokens/s`;
  return <span className="hint-ctl output-rate" role="status" aria-live="off"
    style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}
    title={rate == null ? "等待本轮原生输出 token 用量及耗时"
      : `${turn?.done ? "上轮" : "本轮"}平均输出速度：原生输出 tokens ÷ 本轮总耗时（包含工具执行、思考和等待），不是纯模型生成速度。`}>
    {label}
  </span>;
}
