"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import axios from "axios";
import { MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const formatNumber = new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2 });

const ReservationChat = ({ reservationId }) => {
  const endpoint = `/api/reservation/${reservationId}/chat`;
  const inputId = useId();
  const messageList = useRef(null);
  const unsentMessage = useRef(null);
  const [text, setText] = useState("");
  const [now, setNow] = useState(0);

  const chat = useQuery({
    queryKey: ["reservation-chat", reservationId],
    queryFn: async ({ signal }) => {
      const { data } = await axios.get(endpoint, { signal });
      return { ...data, receivedAt: performance.now() };
    },
    refetchInterval: (query) => query.state.data?.canSend ? 4000 : false,
    retry: false,
  });

  const canSend = chat.data?.canSend;
  const receivedAt = chat.data?.receivedAt ?? 0;
  const elapsed = Math.max(0, now - receivedAt);
  const remainingSeconds = Math.max(0, Math.ceil(((chat.data?.remainingMs ?? 0) - elapsed) / 1000));
  const messageCount = chat.data?.messages.length;

  useEffect(() => {
    const list = messageList.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messageCount]);

  useEffect(() => {
    if (!canSend) return;
    setNow(performance.now());
    const timer = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(timer);
  }, [canSend]);

  const send = useMutation({
    mutationFn: (message) => axios.post(endpoint, message),
    onSuccess: async () => {
      unsentMessage.current = null;
      setText("");
      await chat.refetch();
    },
    onError: () => chat.refetch(),
  });

  const handleSend = (event) => {
    event.preventDefault();
    const messageText = text.trim();
    if (!messageText || send.isPending) return;

    if (unsentMessage.current?.text !== messageText) {
      unsentMessage.current = { text: messageText, clientId: crypto.randomUUID() };
    }
    send.mutate(unsentMessage.current);
  };

  const isOpen = canSend && remainingSeconds > 0;
  const remainingTime = `${formatNumber.format(Math.floor(remainingSeconds / 60))}:${formatNumber.format(remainingSeconds % 60)}`;

  if (chat.error?.response?.status === 404) return null;

  return (
    <Card id="reservation-chat" className="mb-6 min-w-0 scroll-mt-20">
      <CardHeader className="px-4 sm:px-6">
        <CardTitle className="flex items-center gap-2">
          <MessageCircle aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
          گفت‌وگوی رزرو
        </CardTitle>
        {isOpen ? (
          <CardDescription className="text-start">
            مهلت ارسال پیام: <time dir="ltr" dateTime={`PT${remainingSeconds}S`} className="tabular-nums">{remainingTime}</time>
          </CardDescription>
        ) : chat.data && (
          <CardDescription className="text-start">گفت‌وگو فقط خواندنی است.</CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-4 px-4 sm:px-6">
        <p className="text-xs text-muted-foreground">مدیران سایت می‌توانند این گفت‌وگو را برای نظارت مشاهده کنند.</p>
        {chat.isPending && <p role="status" className="text-sm">در حال دریافت پیام‌ها…</p>}
        {chat.isError && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p role="alert">{chat.error.response?.data?.message || "دریافت پیام‌ها ممکن نشد."}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => chat.refetch()}>
              تلاش دوباره
            </Button>
          </div>
        )}
        {chat.data && (
          <div ref={messageList} role="log" aria-label="پیام‌های گفت‌وگو" className="max-h-72 space-y-2 overflow-y-auto rounded-lg border bg-muted/20 p-2 sm:p-3">
            {chat.data.messages.length === 0 && (
              <p className="text-sm text-muted-foreground">هنوز پیامی ارسال نشده است.</p>
            )}
            {chat.data.messages.map((message) => (
              <div key={message.id} className={`w-fit min-w-0 max-w-[92%] sm:max-w-[80%] rounded-lg px-3 py-2 ${message.own ? "ms-auto bg-primary/10" : "bg-muted"}`}>
                <p className="text-xs text-muted-foreground">
                  {message.own ? "شما" : "طرف مقابل"} ·{" "}
                  <time dateTime={message.sentAt}>
                    {new Date(message.sentAt).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}
                  </time>
                </p>
                <p dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed">{message.text}</p>
              </div>
            ))}
          </div>
        )}
        {isOpen && (
          <form className="flex flex-col gap-2" onSubmit={handleSend}>
            <Label htmlFor={inputId}>متن پیام</Label>
            <Textarea
              id={inputId}
              rows={2}
              maxLength={1000}
              dir="auto"
              value={text}
              disabled={send.isPending}
              onChange={(event) => setText(event.target.value)}
              className="min-h-20 max-h-52 resize-y"
            />
            <Button type="submit" className="min-h-11 w-full sm:min-h-9 sm:w-auto sm:self-end" disabled={!text.trim() || send.isPending}>
              ارسال پیام
            </Button>
          </form>
        )}
        {send.isError && (
          <p role="alert" className="text-sm text-destructive">
            {send.error.response?.data?.message || "ارسال پیام ممکن نشد. دوباره تلاش کنید."}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

export default ReservationChat;
