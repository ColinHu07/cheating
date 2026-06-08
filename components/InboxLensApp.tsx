"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Glasses,
  Loader2,
  Mail,
  Mic,
  PenLine,
  RefreshCw,
  Reply,
  Save,
  ShieldCheck,
  Sparkles,
  Wand2,
  X
} from "lucide-react";
import type {
  AvailabilitySummary,
  DraftResult,
  DraftTone,
  EmailCard,
  EmailFeedResponse,
  GmailDraftResult
} from "@/lib/types";

type ViewMode = "triage" | "summarize" | "reply" | "decide" | "followup";

interface StatusState {
  configured: boolean;
  connected: boolean;
  openaiConfigured: boolean;
  geminiConfigured: boolean;
}

interface LocalStatus {
  [emailId: string]: "active" | "ignored" | "later" | "drafted";
}

const modes: Array<{ id: ViewMode; label: string }> = [
  { id: "triage", label: "Triage" },
  { id: "summarize", label: "Summarize" },
  { id: "reply", label: "Reply" },
  { id: "decide", label: "Decide" },
  { id: "followup", label: "Follow-up" }
];

const toneOptions: Array<{ id: DraftTone; label: string }> = [
  { id: "warm", label: "Warm" },
  { id: "concise", label: "Concise" },
  { id: "professional", label: "Pro" },
  { id: "founder", label: "Founder" },
  { id: "support", label: "Support" }
];

export function InboxLensApp({ glassesOnly = false }: { glassesOnly?: boolean }) {
  const [emails, setEmails] = useState<EmailCard[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mode, setMode] = useState<ViewMode>("triage");
  const [feedNote, setFeedNote] = useState("");
  const [feedSource, setFeedSource] = useState<"mock" | "gmail">("mock");
  const [status, setStatus] = useState<StatusState>({
    configured: false,
    connected: false,
    openaiConfigured: false,
    geminiConfigured: false
  });
  const [localStatus, setLocalStatus] = useState<LocalStatus>({});
  const [instruction, setInstruction] = useState("Tell them I can review it and send notes tomorrow morning.");
  const [tone, setTone] = useState<DraftTone>("warm");
  const [calendarAware, setCalendarAware] = useState(true);
  const [availability, setAvailability] = useState<AvailabilitySummary | null>(null);
  const [draft, setDraft] = useState<DraftResult | null>(null);
  const [draftSave, setDraftSave] = useState<GmailDraftResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const selectedEmail = emails[selectedIndex] ?? null;
  const activeEmails = useMemo(
    () => emails.filter((email) => localStatus[email.id] !== "ignored"),
    [emails, localStatus]
  );

  useEffect(() => {
    void refreshStatus();
    void loadEmails(false);
  }, []);

  useEffect(() => {
    if (!selectedEmail) return;
    setDraft(null);
    setDraftSave(null);
    const suggested = selectedEmail.insight.intent.toLowerCase().includes("scheduling")
      ? "Share my availability and ask what works best."
      : selectedEmail.insight.suggestedAction.toLowerCase().includes("ignore")
        ? "No reply needed."
        : "Acknowledge this and say I will follow up soon.";
    setInstruction(suggested);
  }, [selectedEmail?.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.tagName === "TEXTAREA" || target?.tagName === "INPUT") return;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        selectNext();
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        selectPrevious();
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        if (mode === "reply" && draft) void saveDraft();
        else setMode("reply");
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        selectedEmail && markEmail(selectedEmail.id, "ignored");
      }
      if (event.key === "Enter") {
        event.preventDefault();
        setMode((current) => nextMode(current));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  async function refreshStatus() {
    const response = await fetch("/api/auth/google/status");
    const data = (await response.json()) as StatusState;
    setStatus(data);
  }

  async function loadEmails(forceMock: boolean) {
    setLoadingFeed(true);
    try {
      const response = await fetch(`/api/emails${forceMock ? "?mock=1" : ""}`);
      const data = (await response.json()) as EmailFeedResponse;
      setEmails(data.emails);
      setFeedNote(data.note ?? "");
      setFeedSource(data.source);
      setSelectedIndex(0);
    } finally {
      setLoadingFeed(false);
    }
  }

  async function loadAvailability() {
    const response = await fetch("/api/calendar/availability");
    const data = (await response.json()) as AvailabilitySummary;
    setAvailability(data);
    return data;
  }

  async function generateDraft() {
    if (!selectedEmail) return;
    setLoading(true);
    setDraftSave(null);
    try {
      const needsAvailability = calendarAware && isSchedulingIntent(selectedEmail, instruction);
      const availabilityData = needsAvailability ? availability ?? (await loadAvailability()) : undefined;
      const response = await fetch("/api/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: selectedEmail,
          instruction,
          tone,
          calendarAware: needsAvailability
        })
      });
      const data = (await response.json()) as DraftResult;
      setDraft(data);
      setMode("decide");
    } finally {
      setLoading(false);
    }
  }

  async function refineDraft(instructionType: "warmer" | "shorter" | "professional" | "apology") {
    if (!selectedEmail || !draft) return;
    setLoading(true);
    try {
      const response = await fetch("/api/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: selectedEmail,
          draftBody: draft.body,
          instruction: instructionType
        })
      });
      const data = (await response.json()) as DraftResult;
      setDraft(data);
      setMode("decide");
    } finally {
      setLoading(false);
    }
  }

  async function saveDraft() {
    if (!selectedEmail || !draft) return;
    setLoading(true);
    try {
      const response = await fetch("/api/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: selectedEmail,
          draftBody: draft.body
        })
      });
      const data = (await response.json()) as GmailDraftResult;
      setDraftSave(data);
      markEmail(selectedEmail.id, "drafted");
    } finally {
      setLoading(false);
    }
  }

  function selectNext() {
    if (emails.length === 0) return;
    setSelectedIndex((index) => Math.min(index + 1, emails.length - 1));
    setMode("triage");
  }

  function selectPrevious() {
    if (emails.length === 0) return;
    setSelectedIndex((index) => Math.max(index - 1, 0));
    setMode("triage");
  }

  function markEmail(id: string, value: LocalStatus[string]) {
    setLocalStatus((current) => ({ ...current, [id]: value }));
  }

  function toggleListening() {
    if (listening) {
      recognitionRef.current?.stop?.();
      setListening(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setInstruction((current) => current || "Voice dictation is not available in this browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.onresult = (event: any) => {
      const text = Array.from(event.results)
        .map((result: any) => result[0]?.transcript)
        .join(" ")
        .trim();
      if (text) setInstruction(text);
    };
    recognition.onend = () => setListening(false);
    recognition.start();
    setListening(true);
  }

  if (glassesOnly) {
    return (
      <main className="webappShell">
        <GlassesDisplay
          email={selectedEmail}
          mode={mode}
          draft={draft}
          draftSave={draftSave}
          availability={availability}
          localStatus={selectedEmail ? localStatus[selectedEmail.id] : undefined}
          loading={loading || loadingFeed}
        />
        <GestureBar
          onPrevious={selectPrevious}
          onNext={selectNext}
          onReply={() => setMode("reply")}
          onReject={() => selectedEmail && markEmail(selectedEmail.id, "ignored")}
          onApprove={saveDraft}
          canApprove={Boolean(draft)}
        />
      </main>
    );
  }

  return (
    <main className="appShell">
      <header className="topBar">
        <div className="brandLockup">
          <div className="brandMark">
            <Glasses size={22} aria-hidden />
          </div>
          <div>
            <h1>InboxLens</h1>
            <p>Hands-free email decisions</p>
          </div>
        </div>

        <div className="topActions">
          <StatusPill label={feedSource === "gmail" ? "Gmail" : "Mock"} active={feedSource === "gmail"} />
          <StatusPill label={status.openaiConfigured ? "OpenAI" : "Local AI"} active={status.openaiConfigured} />
          <StatusPill label={status.geminiConfigured ? "Gemini" : "No Gemini"} active={status.geminiConfigured} />
          {status.connected ? (
            <button className="iconTextButton" type="button" onClick={() => void loadEmails(false)}>
              <RefreshCw size={16} aria-hidden />
              Refresh
            </button>
          ) : (
            <a className={status.configured ? "iconTextButton" : "iconTextButton disabled"} href="/api/auth/google/login">
              <Mail size={16} aria-hidden />
              Connect Gmail
            </a>
          )}
        </div>
      </header>

      <div className="workspace">
        <aside className="queuePanel" aria-label="Email queue">
          <div className="panelHeader">
            <div>
              <span className="eyebrow">Unread queue</span>
              <h2>{activeEmails.length} decisions</h2>
            </div>
            <button className="iconButton" title="Use mock feed" type="button" onClick={() => void loadEmails(true)}>
              <Sparkles size={18} aria-hidden />
            </button>
          </div>

          {feedNote ? <p className="feedNote">{feedNote}</p> : null}

          <div className="emailList">
            {loadingFeed ? (
              <div className="loadingState">
                <Loader2 size={22} className="spin" aria-hidden />
                Loading triage cards
              </div>
            ) : null}

            {emails.map((email, index) => (
              <button
                key={email.id}
                type="button"
                className={cn("emailRow", index === selectedIndex && "selected", localStatus[email.id])}
                onClick={() => {
                  setSelectedIndex(index);
                  setMode("triage");
                }}
              >
                <span className={`urgencyDot ${email.insight.urgency}`} />
                <span className="emailRowMain">
                  <strong>{email.senderName}</strong>
                  <span>{email.subject}</span>
                </span>
                <span className="emailMeta">{localStatus[email.id] ?? compactTime(email.receivedAt)}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className="displayStage" aria-label="Glasses simulator">
          <div className="modeTabs" role="tablist" aria-label="InboxLens modes">
            {modes.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={mode === item.id}
                className={cn("modeTab", mode === item.id && "active")}
                onClick={() => setMode(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <GlassesDisplay
            email={selectedEmail}
            mode={mode}
            draft={draft}
            draftSave={draftSave}
            availability={availability}
            localStatus={selectedEmail ? localStatus[selectedEmail.id] : undefined}
            loading={loading || loadingFeed}
          />

          <GestureBar
            onPrevious={selectPrevious}
            onNext={selectNext}
            onReply={() => setMode("reply")}
            onReject={() => selectedEmail && markEmail(selectedEmail.id, "ignored")}
            onApprove={saveDraft}
            canApprove={Boolean(draft)}
          />
        </section>

        <aside className="commandPanel" aria-label="Reply controls">
          <div className="panelHeader">
            <div>
              <span className="eyebrow">Voice draft</span>
              <h2>Reply composer</h2>
            </div>
            <button
              className={cn("iconButton", listening && "recording")}
              title={listening ? "Stop dictation" : "Start dictation"}
              type="button"
              onClick={toggleListening}
            >
              <Mic size={18} aria-hidden />
            </button>
          </div>

          <textarea
            className="instructionBox"
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            rows={5}
            aria-label="Reply instruction"
          />

          <div className="toneGrid" aria-label="Tone">
            {toneOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                className={cn("miniButton", tone === option.id && "active")}
                onClick={() => setTone(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <label className="toggleRow">
            <input
              type="checkbox"
              checked={calendarAware}
              onChange={(event) => setCalendarAware(event.target.checked)}
            />
            <CalendarDays size={16} aria-hidden />
            Calendar-aware
          </label>

          <div className="buttonStack">
            <button className="primaryButton" type="button" onClick={generateDraft} disabled={!selectedEmail || loading}>
              {loading ? <Loader2 size={18} className="spin" aria-hidden /> : <Reply size={18} aria-hidden />}
              Draft reply
            </button>
            <div className="buttonRow">
              <button className="iconTextButton" type="button" onClick={() => void refineDraft("warmer")} disabled={!draft || loading}>
                <Wand2 size={16} aria-hidden />
                Warmer
              </button>
              <button className="iconTextButton" type="button" onClick={() => void refineDraft("shorter")} disabled={!draft || loading}>
                <PenLine size={16} aria-hidden />
                Shorter
              </button>
            </div>
          </div>

          <section className="sideSection">
            <div className="sectionTitle">
              <ShieldCheck size={17} aria-hidden />
              Safety
            </div>
            {draft?.warnings.length ? (
              <div className="warningList">
                {draft.warnings.map((warning) => (
                  <div className={`warningItem ${warning.severity}`} key={warning.id}>
                    <CircleAlert size={16} aria-hidden />
                    <span>{warning.message}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mutedText">No draft warnings.</p>
            )}
          </section>

          <section className="sideSection">
            <div className="sectionTitle">
              <CalendarDays size={17} aria-hidden />
              Availability
            </div>
            <div className="slotList">
              {(availability?.slots ?? []).map((slot) => (
                <span className="slotChip" key={`${slot.day}-${slot.label}`}>
                  {slot.day} {slot.label}
                </span>
              ))}
              {!availability ? <button className="miniButton" type="button" onClick={() => void loadAvailability()}>Check calendar</button> : null}
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}

function GlassesDisplay({
  email,
  mode,
  draft,
  draftSave,
  availability,
  localStatus,
  loading
}: {
  email: EmailCard | null;
  mode: ViewMode;
  draft: DraftResult | null;
  draftSave: GmailDraftResult | null;
  availability: AvailabilitySummary | null;
  localStatus?: string;
  loading: boolean;
}) {
  return (
    <div className="glassesFrame">
      <div className="frameGlow" />
      <div className="frameHeader">
        <div>
          <span className="frameKicker">{mode}</span>
          <strong>{email ? email.subject : "Inbox clear"}</strong>
        </div>
        <div className="frameStatus">
          {loading ? <Loader2 size={16} className="spin" aria-hidden /> : <Glasses size={16} aria-hidden />}
        </div>
      </div>

      {!email ? (
        <div className="emptyLens">
          <Mail size={34} aria-hidden />
          <strong>No email selected</strong>
        </div>
      ) : (
        <div className="lensContent">
          {mode === "triage" ? <TriageView email={email} localStatus={localStatus} /> : null}
          {mode === "summarize" ? <SummaryView email={email} /> : null}
          {mode === "reply" ? <ReplyView email={email} draft={draft} availability={availability} /> : null}
          {mode === "decide" ? <DecideView email={email} draft={draft} draftSave={draftSave} /> : null}
          {mode === "followup" ? <FollowUpView email={email} /> : null}
        </div>
      )}

      <div className="frameFooter">
        <span>Unread decision card</span>
        <span>{email ? compactTime(email.receivedAt) : "--"}</span>
      </div>
    </div>
  );
}

function TriageView({ email, localStatus }: { email: EmailCard; localStatus?: string }) {
  return (
    <div className="lensStack">
      <div className="senderBlock">
        <span>{email.insight.relationship}</span>
        <h3>{email.senderName}</h3>
        <p>{email.senderEmail}</p>
      </div>
      <div className="askBlock">
        <span>Ask</span>
        <strong>{email.insight.ask}</strong>
      </div>
      <div className="metricGrid">
        <Metric label="Intent" value={email.insight.intent} />
        <Metric label="Deadline" value={email.insight.deadline} />
        <Metric label="Urgency" value={email.insight.urgency} />
      </div>
      <div className="suggestedAction">
        <Sparkles size={16} aria-hidden />
        <span>{localStatus ? `Marked ${localStatus}` : email.insight.suggestedAction}</span>
      </div>
    </div>
  );
}

function SummaryView({ email }: { email: EmailCard }) {
  return (
    <div className="lensStack">
      <div className="largeLine">{email.insight.summary}</div>
      <div className="threadBox">{email.insight.threadSummary}</div>
      <div className="actionList">
        {email.insight.actionItems.length ? (
          email.insight.actionItems.map((item) => (
            <div className="actionItem" key={item}>
              <Check size={16} aria-hidden />
              {item}
            </div>
          ))
        ) : (
          <div className="actionItem">
            <Archive size={16} aria-hidden />
            No action needed
          </div>
        )}
      </div>
    </div>
  );
}

function ReplyView({
  email,
  draft,
  availability
}: {
  email: EmailCard;
  draft: DraftResult | null;
  availability: AvailabilitySummary | null;
}) {
  return (
    <div className="lensStack">
      <div className="senderBlock compact">
        <span>Reply to</span>
        <h3>{email.senderName}</h3>
      </div>
      {draft ? (
        <pre className="draftPreview">{draft.body}</pre>
      ) : (
        <div className="dictationPrompt">
          <Mic size={28} aria-hidden />
          <strong>Hold to dictate</strong>
          <span>{email.insight.ask}</span>
        </div>
      )}
      {availability ? <div className="calendarNote">{availability.summary}</div> : null}
    </div>
  );
}

function DecideView({
  email,
  draft,
  draftSave
}: {
  email: EmailCard;
  draft: DraftResult | null;
  draftSave: GmailDraftResult | null;
}) {
  return (
    <div className="lensStack">
      {draft ? (
        <>
          <pre className="draftPreview compactDraft">{draft.body}</pre>
          <div className="decisionGrid">
            <Decision icon={<Save size={16} aria-hidden />} label={draftSave ? "Draft saved" : "Save draft"} active={Boolean(draftSave)} />
            <Decision icon={<Wand2 size={16} aria-hidden />} label="Refine" />
            <Decision icon={<X size={16} aria-hidden />} label="Reject" />
          </div>
          {draft.warnings.length ? (
            <div className="warningStrip">{draft.warnings[0].message}</div>
          ) : (
            <div className="safeStrip">
              <ShieldCheck size={15} aria-hidden />
              Preview approved path
            </div>
          )}
        </>
      ) : (
        <div className="dictationPrompt">
          <Reply size={28} aria-hidden />
          <strong>Draft not created</strong>
          <span>{email.insight.suggestedAction}</span>
        </div>
      )}
    </div>
  );
}

function FollowUpView({ email }: { email: EmailCard }) {
  return (
    <div className="lensStack">
      <div className="largeLine">Follow-ups</div>
      <div className="actionList">
        {email.insight.followUps.length ? (
          email.insight.followUps.map((item) => (
            <div className="actionItem" key={item.id}>
              <CalendarDays size={16} aria-hidden />
              <span>
                {item.label}
                {item.due ? <small>{item.due}</small> : null}
              </span>
            </div>
          ))
        ) : (
          <div className="actionItem">
            <Check size={16} aria-hidden />
            Nothing to track
          </div>
        )}
      </div>
    </div>
  );
}

function GestureBar({
  onPrevious,
  onNext,
  onReply,
  onReject,
  onApprove,
  canApprove
}: {
  onPrevious: () => void;
  onNext: () => void;
  onReply: () => void;
  onReject: () => void;
  onApprove: () => void;
  canApprove: boolean;
}) {
  return (
    <div className="gestureBar" aria-label="Gesture simulator">
      <button className="iconButton" title="Previous email" type="button" onClick={onPrevious}>
        <ChevronUp size={18} aria-hidden />
      </button>
      <button className="iconButton" title="Next email" type="button" onClick={onNext}>
        <ChevronDown size={18} aria-hidden />
      </button>
      <button className="iconTextButton" type="button" onClick={onReply}>
        <Mic size={16} aria-hidden />
        Reply
      </button>
      <button className="iconButton reject" title="Reject" type="button" onClick={onReject}>
        <ArrowLeft size={18} aria-hidden />
      </button>
      <button className="iconButton approve" title="Approve draft" type="button" onClick={onApprove} disabled={!canApprove}>
        <ArrowRight size={18} aria-hidden />
      </button>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Decision({ icon, label, active = false }: { icon: React.ReactNode; label: string; active?: boolean }) {
  return (
    <div className={cn("decisionChip", active && "active")}>
      {icon}
      {label}
    </div>
  );
}

function StatusPill({ label, active }: { label: string; active: boolean }) {
  return <span className={cn("statusPill", active && "active")}>{label}</span>;
}

function nextMode(mode: ViewMode): ViewMode {
  const index = modes.findIndex((item) => item.id === mode);
  return modes[(index + 1) % modes.length].id;
}

function compactTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function cn(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

function isSchedulingIntent(email: EmailCard, instructionText: string) {
  return /\b(schedule|scheduling|meet|calendar|available|availability|free|tuesday|wednesday|thursday|friday|next week)\b/i.test(
    `${email.insight.intent} ${email.insight.ask} ${instructionText}`
  );
}
