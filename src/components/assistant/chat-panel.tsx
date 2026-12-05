"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { ArrowUp, Paperclip, Square, SquarePen, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MarkdownContent } from "@/components/markdown-content";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { UsageRing } from "./usage-ring";
import { cn } from "@/lib/utils";
import { friendlyErrorResponse } from "@/lib/assistant/client-fetch";
import { isReceiptFile } from "@/lib/finance/dropped-receipt";
import { deleteUploadedReceipts, uploadReceiptFile } from "@/lib/finance/receipt-upload";
import { parseReceiptMarkers, receiptMessage, type ReceiptMarker } from "@/lib/assistant/receipt-marker";
import { ProposalCard } from "./proposal-card";
import { ToolCard } from "./tool-cards";

const MAX_CHARS = 2000;
const SUGGESTIONS = ["What's due?", "Upcoming events", "Which projects am I on?"];

class ThreadHolder {
  constructor(public id: string | null) {}
  set(id: string | null) {
    this.id = id;
  }
}

/** A receipt waiting beside the text box; previewUrl is a local blob URL of the shrunken image (null for PDFs). */
type PendingReceipt = ReceiptMarker & { previewUrl: string | null };

type ProposalOutput = { status?: string; proposalId?: string; preview?: string; warning?: string; editable?: Record<string, string> };

export function ChatPanel({
  greeting,
  firstName,
  execUsage,
  compact = false,
  hint,
}: {
  greeting: string;
  firstName: string;
  execUsage: { used: number; cap: number } | null;
  /** The narrow side-panel version: a short intro instead of the big greeting, and no page heading. */
  compact?: boolean;
  /** One line of what to try, shown in the compact intro. */
  hint?: string;
}) {
  // Mutable holder (not a ref) so the transport closures below stay lint-clean.
  const [thread] = useState(() => new ThreadHolder(null));
  const [input, setInput] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  /** Receipts attached but not sent yet, so words can be added first. */
  const [pending, setPending] = useState<PendingReceipt[]>([]);
  const dropPending = (items: PendingReceipt[]) => {
    items.forEach((r) => r.previewUrl && URL.revokeObjectURL(r.previewUrl));
    void deleteUploadedReceipts(items.map((r) => r.path));
  };
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  // Leaving the chat with receipts still waiting next to the text box: delete them from storage.
  useEffect(() => {
    const abandon = () => dropPending(pendingRef.current);
    window.addEventListener("pagehide", abandon);
    return () => {
      window.removeEventListener("pagehide", abandon);
      abandon();
    };
  }, []);

  const [transport] = useState(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: () => ({ threadId: thread.id }),
        fetch: async (url, init) => {
          const res = await fetch(url, init);
          const id = res.headers.get("x-thread-id");
          if (id) thread.set(id);
          return friendlyErrorResponse(res);
        },
      }),
  );

  const { messages, setMessages, sendMessage, status, error, regenerate, stop } = useChat({
    transport,
  });

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, status]);

  const started = messages.length > 0;
  const busy = status === "submitted" || status === "streaming";
  const tooLong = input.length > MAX_CHARS;
  const capReached = !!error && /limit|midnight/i.test(error.message);

  // The composer remounts when the empty state gives way to the thread; keep the cursor in it.
  useEffect(() => {
    if (started) inputRef.current?.focus();
  }, [started]);

  function submit(text: string) {
    const t = text.trim();
    if ((!t && pending.length === 0) || busy || t.length > MAX_CHARS) return;
    sendMessage({ text: pending.length ? receiptMessage(pending, t) : t });
    pending.forEach((r) => r.previewUrl && URL.revokeObjectURL(r.previewUrl));
    setPending([]);
    setInput("");
  }

  // ⌘K can hand this panel a question. Only the panel the person can actually see answers (the other one may be hidden).
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });
  useEffect(() => {
    function onSubmit(e: Event) {
      const text = (e as CustomEvent<{ text: string }>).detail?.text;
      const box = inputRef.current;
      const hidden = !box || box.closest("[inert]") !== null;
      if (text && !hidden) submitRef.current(text);
    }
    window.addEventListener("assistant-submit", onSubmit);
    return () => window.removeEventListener("assistant-submit", onSubmit);
  }, []);

  /** A dropped, pasted or picked receipt: shrink and upload it, then hold it next to the text box until Send (you approve the card after). */
  async function attachReceipts(files: File[]) {
    const picked = files.filter(isReceiptFile).slice(0, Math.max(0, 5 - pending.length));
    if (picked.length === 0 || busy || reading) return;
    setAttachError(null);
    setReading(true);
    try {
      const uploaded: PendingReceipt[] = [];
      for (const f of picked) {
        const ref = await uploadReceiptFile(f);
        uploaded.push({ path: ref.path, name: ref.file_name, size: ref.size_bytes, takenOn: ref.taken_on ?? undefined, previewUrl: ref.preview_url });
      }
      setPending((cur) => [...cur, ...uploaded].slice(0, 5));
      inputRef.current?.focus();
    } catch (e) {
      setAttachError(e instanceof Error ? e.message : "Couldn't upload that receipt.");
    } finally {
      setReading(false);
    }
  }

  function newChat() {
    thread.set(null);
    setMessages([]);
    dropPending(pending);
    setPending([]);
  }

  const composer = (
    <form
      className={cn("w-full", compact ? "max-w-none" : started ? "mx-auto max-w-2xl" : "max-w-xl")}
      onSubmit={(e) => {
        e.preventDefault();
        submit(input);
      }}
    >
      <div
        className={cn(
          "flex items-end gap-2 border bg-card shadow-lg shadow-black/5 transition-shadow focus-within:ring-4 focus-within:ring-link/15",
          started ? "rounded-3xl p-1.5 pl-4" : "rounded-3xl p-2.5 pl-5 ring-4 ring-link/10",
        )}
      >
        <Textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit(input);
            }
          }}
          onPaste={(e) => {
            const files = [...e.clipboardData.files].filter(isReceiptFile);
            if (files.length === 0) return;
            e.preventDefault();
            void attachReceipts(files);
          }}
          placeholder={pending.length ? "Add a note, or just send..." : started ? "Reply..." : "Ask anything, or drop a receipt..."}
          rows={1}
          className={cn(
            "max-h-40 resize-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent",
            started ? "min-h-9 py-2" : "min-h-14 py-3 text-base",
          )}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*,.heic,.heif,application/pdf"
          multiple
          hidden
          onChange={(e) => {
            void attachReceipts([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="rounded-full"
          disabled={busy || reading}
          onClick={() => fileRef.current?.click()}
          aria-label="Attach a receipt"
          title="Attach a receipt"
        >
          <Paperclip className="size-4" />
        </Button>
        {busy ? (
          <Button type="button" size="icon" variant="outline" className="rounded-full" onClick={() => stop()} aria-label="Stop">
            <Square className="size-4" />
          </Button>
        ) : (
          <Button type="submit" size="icon" className="rounded-full" disabled={(!input.trim() && pending.length === 0) || tooLong} aria-label="Send">
            <ArrowUp className="size-4" />
          </Button>
        )}
      </div>
      {pending.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2 px-1">
          {pending.map((r) => (
            <span key={r.path} className="inline-flex max-w-full items-center gap-2 rounded-2xl border bg-card p-1.5 pr-3 text-xs">
              {r.previewUrl ? (
                <a href={r.previewUrl} target="_blank" rel="noreferrer" title="Open full size" className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r.previewUrl} alt={`Preview of ${r.name}`} className="size-12 rounded-lg border object-cover object-top" />
                </a>
              ) : (
                <span className="grid size-12 shrink-0 place-items-center rounded-lg border bg-muted"><Paperclip className="size-4" /></span>
              )}
              <span className="min-w-0">
                <span className="block max-w-40 truncate">{r.name}</span>
                {r.takenOn && <span className="block text-muted-foreground">taken {r.takenOn}</span>}
              </span>
              <button type="button" aria-label={`Remove ${r.name}`} className="shrink-0 text-muted-foreground hover:text-foreground" onClick={() => {
                  setPending((cur) => cur.filter((x) => x.path !== r.path));
                  dropPending([r]);
                }}>
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {(reading || attachError) && (
        <p className={cn("mt-1 px-4 text-xs", attachError ? "text-destructive" : "text-muted-foreground")}>
          {attachError ?? "Uploading the receipt..."}
        </p>
      )}
      {input.length > MAX_CHARS * 0.8 && (
        <p className={cn("mt-1 px-4 text-xs", tooLong ? "text-destructive" : "text-muted-foreground")}>
          {input.length}/{MAX_CHARS}
        </p>
      )}
    </form>
  );

  return (
    <div
      data-assistant-drop
      className="relative flex min-h-0 flex-1 flex-col"
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(e) => {
        const files = [...e.dataTransfer.files];
        setDragOver(false);
        if (!files.some(isReceiptFile)) return;
        e.preventDefault();
        e.stopPropagation();
        void attachReceipts(files);
      }}
    >
      {dragOver && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-3xl border-2 border-dashed border-foreground bg-background/85 text-center">
          <div>
            <p className="font-semibold">Drop the receipt</p>
            <p className="text-sm text-muted-foreground">Add a note if you like, then send.</p>
          </div>
        </div>
      )}
      {started && (
        <div className="flex h-8 items-center justify-end">
          <Button size="sm" variant="ghost" onClick={newChat} disabled={busy}>
            <SquarePen className="mr-1.5 size-4" /> New chat
          </Button>
        </div>
      )}

      {!started && compact ? (
        <div className="flex min-h-0 flex-1 flex-col justify-end gap-4 pb-2">
          <div className="space-y-1.5">
            <p className="font-display text-3xl leading-none tracking-tight">
              Hi, <span className="text-link">{firstName}.</span>
            </p>
            <p className="text-sm text-muted-foreground">
              Ask about your projects, tasks and events. For changes, I&apos;ll propose them and you approve.
            </p>
            {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
          </div>
          {composer}
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => submit(s)}
                className="rounded-full border bg-background/60 px-3.5 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : !started ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-2 text-center [background:radial-gradient(ellipse_60%_45%_at_50%_62%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent_70%)]">
          <div className="space-y-3">
            <h1 className="font-display text-5xl leading-[0.95] tracking-tight sm:text-7xl">
              {greeting},
              <br />
              <span className="text-link">{firstName}.</span>
            </h1>
            <p className="mx-auto max-w-sm text-sm text-muted-foreground">
              Ask about your projects, tasks and events. For changes, I&apos;ll propose them and you approve.
            </p>
          </div>
          {composer}
          <div className="flex max-w-xl flex-wrap justify-center gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => submit(s)}
                className="rounded-full border bg-background/60 px-3.5 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-2xl space-y-6 py-4">
              {messages.map((m) =>
                m.role === "user" ? (
                  <UserBubble key={m.id} raw={m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")} />
                ) : (
                  <div key={m.id} className="flex gap-3">
                    <Avatar180 />
                    <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
                      {m.parts.map((part, i) => {
                        if (part.type === "text") return <MarkdownContent key={i} body={part.text} noImages />;
                        if (!part.type.startsWith("tool-")) return null;
                        const toolPart = part as { type: string; state: string; output?: unknown };
                        const toolName = toolPart.type.slice("tool-".length);
                        if (toolPart.state !== "output-available") {
                          return toolName.startsWith("propose_") ? null : (
                            <p key={i} className="text-xs text-muted-foreground">Looking that up...</p>
                          );
                        }
                        if (toolName.startsWith("propose_")) {
                          const out = toolPart.output as ProposalOutput;
                          if (out.status === "awaiting_user_approval" && out.proposalId && out.preview) {
                            return <ProposalCard key={i} proposalId={out.proposalId} preview={out.preview} warning={out.warning} editable={out.editable} />;
                          }
                          return null;
                        }
                        return <ToolCard key={i} toolName={toolName} output={toolPart.output} />;
                      })}
                    </div>
                  </div>
                ),
              )}

              {status === "submitted" && (
                <div className="flex items-center gap-3">
                  <Avatar180 />
                  <p className="text-sm text-muted-foreground">Thinking...</p>
                </div>
              )}
              {error && (
                <div className="rounded-md border border-status-bad-foreground/30 bg-status-bad px-3 py-2 text-sm">
                  <p>{error.message || "Something went wrong."}</p>
                  {!capReached && (
                    <Button size="sm" variant="outline" className="mt-2" onClick={() => regenerate()}>
                      Retry
                    </Button>
                  )}
                </div>
              )}
              <div ref={bottom} />
            </div>
          </div>
          <div className="pt-2 pb-1">{composer}</div>
        </>
      )}

      {execUsage && (
        <div className="flex h-8 shrink-0 items-center justify-end">
          <UsageRing used={execUsage.used} cap={execUsage.cap} />
        </div>
      )}
    </div>
  );
}

function UserBubble({ raw }: { raw: string }) {
  const { text, receipts } = parseReceiptMarkers(raw);
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-3xl rounded-br-md bg-accent px-4 py-2 text-accent-foreground">
        <p className="whitespace-pre-wrap text-sm">{text}</p>
        {receipts.map((r) => (
          <p key={r.path} className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Paperclip className="size-3" /> <span className="truncate">{r.name}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

function Avatar180() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/logo-icon.png" alt="" aria-hidden className="mt-0.5 size-7 shrink-0 object-contain" />
  );
}
