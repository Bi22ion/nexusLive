"use client";

import * as React from "react";
import Link from "next/link";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/cn";
import { subscribeWithRetry } from "@/lib/realtime/subscribeWithRetry";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { RoomDetail } from "@/lib/roomTypes";

type ChatMessage = {
  id: string;
  senderId: string | null;
  senderName: string;
  message: string;
  createdAt: string;
};

type ChatUser = { id: string; name: string };
type ProfileRow = { username?: string | null; display_name?: string | null };
type ProfileRelation = ProfileRow & { id?: string | null };
type MessageRow = {
  id?: string | number | null;
  sender_id?: string | null;
  message?: string | null;
  created_at?: string | null;
  sender?: ProfileRelation | ProfileRelation[] | null;
};

interface RoomChatProps {
  room: RoomDetail;
  className?: string;
}

function textValue(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function pickProfileName(
  profile: ProfileRow | null | undefined,
  fallback = "Viewer"
): string {
  return profile?.display_name?.trim() || profile?.username?.trim() || fallback;
}

function pickSender(
  relation: MessageRow["sender"]
): ProfileRelation | null {
  if (Array.isArray(relation)) return relation[0] ?? null;
  return relation ?? null;
}

function sessionDisplayName(user: {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}): string {
  const metadata = user.user_metadata;
  const metaName =
    typeof metadata?.display_name === "string"
      ? metadata.display_name
      : typeof metadata?.username === "string"
        ? metadata.username
        : null;
  return metaName?.trim() || user.email?.split("@")[0] || "Viewer";
}

export function RoomChat({ room, className }: RoomChatProps) {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [sending, setSending] = React.useState(false);
  const [chatAvailable, setChatAvailable] = React.useState(true);
  const [chatReady, setChatReady] = React.useState(false);
  const [user, setUser] = React.useState<ChatUser | null>(null);
  const [authLoading, setAuthLoading] = React.useState(true);

  const userRef = React.useRef<ChatUser | null>(null);
  const channelRef = React.useRef<RealtimeChannel | null>(null);
  const chatScrollRef = React.useRef<HTMLDivElement>(null);
  const lastSentAtRef = React.useRef(0);

  const isCommunity = room.kind === "community" && Boolean(room.streamId);
  const roomKey = `${room.kind}:${room.streamId ?? room.username}`;

  React.useEffect(() => {
    userRef.current = user;
  }, [user]);

  React.useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let active = true;

    const loadUser = async () => {
      const { data } = await supabase.auth.getUser();
      if (!active) return;

      const authUser = data.user;
      if (!authUser) {
        setUser(null);
        setAuthLoading(false);
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("username, display_name")
        .eq("id", authUser.id)
        .maybeSingle();
      if (!active) return;

      setUser({
        id: authUser.id,
        name: pickProfileName(
          profile as ProfileRow | null,
          sessionDisplayName(authUser)
        ),
      });
      setAuthLoading(false);
    };

    void loadUser();

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!session?.user) {
          setUser(null);
          setAuthLoading(false);
          return;
        }
        setUser({
          id: session.user.id,
          name: sessionDisplayName(session.user),
        });
        setAuthLoading(false);
      }
    );

    return () => {
      active = false;
      subscription?.subscription?.unsubscribe();
    };
  }, [supabase]);

  React.useEffect(() => {
    if (!supabase) {
      setChatAvailable(false);
      setChatReady(false);
      setLoading(false);
      return;
    }

    let active = true;
    setMessages([]);
    setNewMessage("");
    setLoading(true);
    setChatAvailable(true);
    setChatReady(false);

    const appendMessage = (message: ChatMessage) => {
      setMessages((previous) => {
        if (previous.some((item) => item.id === message.id)) return previous;
        return [...previous, message].slice(-80);
      });
    };

    if (isCommunity && room.streamId) {
      const streamId = room.streamId;
      const channel = supabase.channel(`room-chat:stream:${streamId}`);
      channelRef.current = channel;

      const loadMessages = async () => {
        const withSenders = await supabase
          .from("live_chat_messages")
          .select(
            `id, sender_id, message, created_at, sender:profiles!live_chat_messages_sender_id_fkey(id, username, display_name)`
          )
          .eq("stream_id", streamId)
          .order("created_at", { ascending: true })
          .limit(60);

        let rows = (withSenders.data ?? []) as unknown as MessageRow[];
        let error = withSenders.error;

        if (error) {
          const fallback = await supabase
            .from("live_chat_messages")
            .select("id, sender_id, message, created_at")
            .eq("stream_id", streamId)
            .order("created_at", { ascending: true })
            .limit(60);
          rows = (fallback.data ?? []) as unknown as MessageRow[];
          error = fallback.error;
        }

        if (!active) return;
        if (error) {
          setChatAvailable(false);
          setMessages([]);
          setLoading(false);
          return;
        }

        const mapped = rows
          .map((row): ChatMessage | null => {
            const id = row.id !== null && row.id !== undefined ? String(row.id) : "";
            const message = textValue(row.message, 400);
            if (!id || !message) return null;
            const sender = pickSender(row.sender);
            return {
              id,
              senderId: row.sender_id ?? sender?.id ?? null,
              senderName: pickProfileName(sender),
              message,
              createdAt: row.created_at || "",
            };
          })
          .filter((message): message is ChatMessage => message !== null);

        setMessages(mapped);
        setChatAvailable(true);
        setLoading(false);
      };

      void loadMessages();

      channel.on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "live_chat_messages",
          filter: `stream_id=eq.${streamId}`,
        },
        (payload) => {
          const row = payload.new as MessageRow;
          const messageId =
            row.id !== null && row.id !== undefined ? String(row.id) : "";
          const message = textValue(row.message, 400);
          if (!messageId || !message) return;

          const senderId = row.sender_id ? String(row.sender_id) : null;
          const createdAt = row.created_at || new Date().toISOString();
          const currentUser = userRef.current;

          if (currentUser && senderId === currentUser.id) {
            appendMessage({
              id: messageId,
              senderId,
              senderName: currentUser.name,
              message,
              createdAt,
            });
            return;
          }

          appendMessage({
            id: messageId,
            senderId,
            senderName: "Viewer",
            message,
            createdAt,
          });

          if (senderId) {
            void supabase
              .from("profiles")
              .select("username, display_name")
              .eq("id", senderId)
              .maybeSingle()
              .then(({ data }) => {
                if (!active || !data) return;
                const resolvedName = pickProfileName(data as ProfileRow);
                setMessages((previous) =>
                  previous.map((item) =>
                    item.id === messageId && item.senderName === "Viewer"
                      ? { ...item, senderName: resolvedName }
                      : item
                  )
                );
              });
          }
        }
      );

      setChatReady(true);
      const stop = subscribeWithRetry(channel);

      return () => {
        active = false;
        stop();
        supabase.removeChannel(channel);
        if (channelRef.current === channel) channelRef.current = null;
      };
    }

    const channel = supabase.channel(`room-chat:${roomKey}`, {
      config: { broadcast: { self: true } },
    });
    channelRef.current = channel;

    channel.on("broadcast", { event: "message" }, ({ payload }) => {
      if (!payload || typeof payload !== "object") return;
      const record = payload as Record<string, unknown>;
      const id = textValue(record.id, 80);
      const message = textValue(record.message, 240);
      const senderName = textValue(record.senderName, 40) || "Viewer";
      const senderId = textValue(record.senderId, 80) || null;
      const createdAt =
        textValue(record.createdAt, 40) || new Date().toISOString();

      if (!id || !message) return;
      appendMessage({ id, senderId, senderName, message, createdAt });
    });

    const stop = subscribeWithRetry(channel, 4, (status) => {
      if (!active) return;
      if (status === "SUBSCRIBED") {
        setChatAvailable(true);
        setChatReady(true);
        setLoading(false);
      } else if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        setChatReady(false);
      } else if (status === "FAILED") {
        setChatAvailable(false);
        setChatReady(false);
        setLoading(false);
      }
    });

    return () => {
      active = false;
      stop();
      supabase.removeChannel(channel);
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [isCommunity, room.streamId, roomKey, supabase]);

  React.useEffect(() => {
    const element = chatScrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [loading, messages]);

  const sendMessage = async () => {
    const text = newMessage.trim().slice(0, 240);
    if (!text || sending) return;

    if (!user) {
      toast.error("Sign in to join the live chat.");
      return;
    }
    if (!supabase || !chatAvailable) {
      toast.error("Live chat is unavailable right now.");
      return;
    }

    const now = Date.now();
    if (now - lastSentAtRef.current < 700) {
      toast.info("Give it a second before sending another message.");
      return;
    }

    setSending(true);
    try {
      if (isCommunity && room.streamId) {
        const { data, error } = await supabase
          .from("live_chat_messages")
          .insert({
            stream_id: room.streamId,
            sender_id: user.id,
            message: text,
          })
          .select("id, sender_id, message, created_at")
          .single();

        if (error) {
          toast.error("Unable to send message right now.");
          return;
        }

        const inserted = data as unknown as MessageRow | null;
        const id =
          inserted?.id !== null && inserted?.id !== undefined
            ? String(inserted.id)
            : "";
        if (id) {
          setMessages((previous) => {
            if (previous.some((item) => item.id === id)) return previous;
            return [
              ...previous,
              {
                id,
                senderId: user.id,
                senderName: user.name,
                message: inserted?.message || text,
                createdAt: inserted?.created_at || new Date().toISOString(),
              },
            ].slice(-80);
          });
        }
        setNewMessage("");
      } else {
        if (!chatReady || !channelRef.current) {
          toast.error("Chat is still connecting. Try again in a moment.");
          return;
        }

        const id =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const createdAt = new Date().toISOString();
        const payload = {
          id,
          senderId: user.id,
          senderName: user.name,
          message: text,
          createdAt,
        };

        const result = await channelRef.current.send({
          type: "broadcast",
          event: "message",
          payload,
        });
        if (result !== "ok") {
          toast.error("Chat is still connecting. Try again in a moment.");
          return;
        }

        setMessages((previous) => {
          if (previous.some((item) => item.id === id)) return previous;
          return [
            ...previous,
            {
              id,
              senderId: user.id,
              senderName: user.name,
              message: text,
              createdAt,
            },
          ].slice(-80);
        });
        setNewMessage("");
      }

      lastSentAtRef.current = now;
    } catch {
      toast.error("Unable to send chat message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Live chat"
      className={cn("flex min-h-0 flex-col", className)}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-400">
            Live chat
          </h2>
          {chatAvailable ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Live
            </span>
          ) : (
            <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-amber-400">
              Unavailable
            </span>
          )}
        </div>
        {!isCommunity ? (
          <span className="text-[10px] text-neutral-600">
            Not saved after you leave
          </span>
        ) : null}
      </div>

      <div
        ref={chatScrollRef}
        aria-live="polite"
        aria-relevant="additions"
        className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-black/25 px-4 py-2"
      >
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-xs text-neutral-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Connecting to chat…
          </div>
        ) : !chatAvailable ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs leading-relaxed text-neutral-600">
            Live chat is unavailable right now.
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs leading-relaxed text-neutral-600">
            {isCommunity
              ? "No messages yet. Say hello to the room."
              : "You're early. Start the conversation."}
          </div>
        ) : (
          messages.map((message) => {
            const isSelf = Boolean(user && message.senderId === user.id);
            return (
              <div
                key={message.id}
                className="flex items-start gap-2 text-xs leading-relaxed"
              >
                <span
                  className={cn(
                    "shrink-0 font-semibold",
                    isSelf ? "text-red-300" : "text-violet-300"
                  )}
                >
                  {isSelf ? "You" : message.senderName}
                </span>
                <span className="min-w-0 break-words text-neutral-200">
                  {message.message}
                </span>
              </div>
            );
          })
        )}
      </div>

      <div className="shrink-0 border-t border-white/[0.06] p-3">
        {authLoading ? (
          <div className="flex h-10 items-center justify-center rounded-xl border border-white/[0.06] bg-black/30 text-xs text-neutral-600">
            Checking your account…
          </div>
        ) : !user ? (
          <Link
            href={`/login?next=${encodeURIComponent(room.href)}`}
            className="flex h-10 w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-xs font-semibold text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            Sign in to join the live chat
          </Link>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2"
          >
            <label htmlFor="room-chat-message" className="sr-only">
              Chat message
            </label>
            <input
              id="room-chat-message"
              type="text"
              value={newMessage}
              onChange={(event) => setNewMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey) return;
                if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
                  return;
                }
                event.preventDefault();
                void sendMessage();
              }}
              maxLength={240}
              autoComplete="off"
              placeholder={
                chatReady && chatAvailable ? "Say something…" : "Connecting chat…"
              }
              disabled={!chatAvailable || !chatReady || sending}
              className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white outline-none transition-colors placeholder:text-neutral-600 focus:border-red-500/50 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={
                !chatAvailable || !chatReady || sending || !newMessage.trim()
              }
              aria-label="Send chat message"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white transition-colors hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
