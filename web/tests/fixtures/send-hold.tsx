import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BtwPanel } from "../../src/components/BtwPanel";
import { Composer } from "../../src/components/Composer";
import { ComposerDraftStore } from "../../src/composer-drafts";
import type { SendMode } from "../../src/composer-submit";
import { createRuntime, type PendingQuery } from "../../src/reducer";
import "../../src/index.css";
import "../../src/App.css";

const params = new URLSearchParams(location.search);
const noop = () => {};

export function Fixture() {
  const [drafts] = useState(() => new ComposerDraftStore());
  const [sendMode, setSendMode] = useState<SendMode>("steer");
  const [draftKey, setDraftKey] = useState("first-draft");
  const [queue, setQueue] = useState<PendingQuery[]>([]);
  const [events, setEvents] = useState<{ kind: string; prompt: string }[]>([]);
  const record = (kind: string, prompt = "") => {
    setEvents(current => [...current, { kind, prompt }]);
    return true;
  };
  const common = {
    draftKey, draftStore: drafts, sendMode, engine: "claude" as const, catalog: {},
    unconfirmedQueued: [], unconfirmedReplaceable: [],
    queueCapacity: params.has("full") ? { maxCount: 0 } : {}, replaceQueueCapacity: {},
    onEnqueue: (query: PendingQuery) => {
      record("queue", query.prompt);
      setQueue(current => [...current, { ...query, msg_id: `msg-${current.length}`, queueState: "queued" }]);
      return true;
    },
    onInterrupt: () => record("stop"),
    onSetPending: (query: PendingQuery) => record("replace", query.prompt),
    onRemoveQueued: noop, onInspectQueued: noop, onSetModel: noop, onSetEffort: noop,
    onSetServiceTier: () => true, onSetAutoCompact: () => true,
  };
  return <main style={{ display: "flex", flexDirection: "column", height: "100dvh" }}>
    <button data-testid="switch-draft" onClick={() => setDraftKey("second-draft")}>Switch draft</button>
    <output data-testid="events" style={{ flex: "none", height: 32, overflow: "auto" }}>{JSON.stringify(events)}</output>
    <div style={{ flex: 1, minHeight: 0 }} />
    {params.has("side") ? <BtwPanel {...common}
      sid={draftKey} rt={{ ...createRuntime(), state: "running", queue }}
      chats={[{ sid: draftKey, engine: "claude", title: "Side chat", state: "running", needsAnswer: false }]}
      active="btw" hasArtifact={false} onTab={noop} onNew={noop} onSelect={noop} onCloseChat={noop}
      onAnswerQuestion={noop} onCollapse={noop} onDismissNotice={noop} onSetSendMode={setSendMode}
      onSend={prompt => record("send", prompt)} onSteer={prompt => record("steer", prompt)} />
    : <Composer {...common}
      state="running" connState="connected" wrapperOnline setSendMode={setSendMode}
      queue={queue} pendingSend={null} failedDeferred={[]} surface={params.has("work") ? "work" : "code"}
      model="opus" effort="high" perm="bypassPermissions"
      permissionProfile={null} permissionProfiles={null} webSearch={null} collaborationMode="default"
      editPrompt={null} onEditConsumed={noop} onSetPerm={noop} onSetPermissionProfile={noop}
      onGetPermissionProfiles={noop} onSetWebSearch={noop} onSetCollaborationMode={noop}
      onClear={noop} onContext={noop} contextReport={null}
      onSendQuery={prompt => record("send", prompt)} onSteerQuery={prompt => record("steer", prompt)} />}
  </main>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
