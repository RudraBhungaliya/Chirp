import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Camera, Check, FileText, Headphones, Image, Mic, Plus, Send, Smile, X } from "lucide-react";
import EmojiPicker from "@/components/common/EmojiPicker";
import IconButton from "@/components/common/IconButton";
import Menu from "@/components/common/Menu";
import { pickFiles } from "@/lib/media";
import { editMessage, send, sendTyping } from "@/state/engine";
import { usePrefs } from "@/state/preferences";
import { attempt } from "@/state/store";
import CameraCapture from "./CameraCapture";
import Quote from "./Quote";
import VoiceRecorder from "./VoiceRecorder";

const drafts = new Map(); // unsent text survives switching chats
const MAX_HEIGHT = 160;

// Remounted per chat, and per message being edited
export default function Composer({ chat, replyTo, editing, onClearReply, onFiles, onDone }) {
  const { enterSends } = usePrefs();
  const [value, setValue] = useState(editing ? editing.content : drafts.get(chat._id) || "");
  const [emoji, setEmoji] = useState(false);
  const [recording, setRecording] = useState(false);
  const [camera, setCamera] = useState(false);
  const input = useRef(null);
  const emojiBox = useRef(null);

  useEffect(() => {
    // Focusing on touch screens would pop up the keyboard
    if (window.matchMedia("(pointer: fine)").matches || editing || replyTo) input.current?.focus();
  }, [editing, replyTo]);

  useEffect(() => {
    if (!editing) drafts.set(chat._id, value);
  }, [value, chat._id, editing]);
  useEffect(() => () => sendTyping(chat._id, null), [chat._id]);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value, recording]);

  useEffect(() => {
    if (!emoji) return;
    const close = (e) => !emojiBox.current?.contains(e.target) && setEmoji(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [emoji]);

  const text = value.trim();

  const submit = async () => {
    if (editing) {
      if (!text && editing.type === "text") return;
      if (text !== editing.content) await attempt(editMessage(editing, text));
      return onDone();
    }
    if (!text) return;
    send(chat._id, { content: text, replyTo });
    setValue("");
    setEmoji(false);
    onClearReply();
    sendTyping(chat._id, null);
    input.current?.focus();
  };

  const insert = (symbol) => {
    const el = input.current;
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    setValue(value.slice(0, start) + symbol + value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + symbol.length, start + symbol.length);
    });
  };

  const attach = async (accept, asDocument = false) => {
    const files = await pickFiles({ accept, multiple: true });
    if (files.length) onFiles(files, asDocument);
  };

  return (
    <div className="relative bg-bar z-10 shrink-0">
      {editing && (
        <div className="flex items-center gap-2 px-4 pt-2 text-sm text-brand">
          <span className="flex-1">Editing message</span>
          <IconButton icon={X} label="Cancel editing" onClick={onDone} />
        </div>
      )}
      {replyTo && !editing && (
        <div className="flex items-center gap-2 px-3 pt-2">
          <Quote quote={replyTo} />
          <IconButton icon={X} label="Cancel reply" onClick={onClearReply} />
        </div>
      )}
      <div className="flex items-end gap-1 px-2.5 py-2">
        {recording ? (
          <VoiceRecorder
            chatId={chat._id}
            onClose={() => setRecording(false)}
            onSend={(file, meta) => {
              send(chat._id, { file, type: "audio", meta, replyTo });
              setRecording(false);
              onClearReply();
            }}
          />
        ) : (
          <>
            <div ref={emojiBox}>
              {emoji && (
                <div className="absolute bottom-full left-2 mb-2 rounded-xl bg-raised border border-line shadow-2xl">
                  <EmojiPicker onPick={insert} />
                </div>
              )}
              <IconButton icon={Smile} label="Emoji" active={emoji} onClick={() => setEmoji(!emoji)} iconClass="w-6 h-6" />
            </div>
            {!editing && (
              <Menu
                align="start"
                trigger={<IconButton icon={Plus} label="Attach" iconClass="w-6 h-6" />}
                items={[
                  { label: "Photos & videos", icon: Image, onSelect: () => attach("image/*,video/*") },
                  { label: "Camera", icon: Camera, onSelect: () => setCamera(true) },
                  { label: "Document", icon: FileText, onSelect: () => attach("", true) },
                  { label: "Audio", icon: Headphones, onSelect: () => attach("audio/*") },
                ]}
              />
            )}
            <textarea
              ref={input}
              rows={1}
              value={value}
              maxLength={65536}
              aria-label="Message"
              placeholder="Type a message"
              onChange={(e) => {
                setValue(e.target.value);
                if (!editing) sendTyping(chat._id, e.target.value ? "typing" : null);
              }}
              onKeyDown={(e) => {
                // isComposing: Enter is confirming an IME suggestion, not sending
                if (e.key === "Enter" && !e.nativeEvent.isComposing && (enterSends ? !e.shiftKey : e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  submit();
                } else if (e.key === "Escape") {
                  if (editing) onDone();
                  else if (replyTo) onClearReply();
                }
              }}
              onPaste={(e) => {
                const files = [...e.clipboardData.files];
                if (files.length && !editing) {
                  e.preventDefault();
                  onFiles(files);
                }
              }}
              className="flex-1 min-w-0 resize-none px-4 py-2.5 mx-1 bg-field text-ink placeholder:text-dim rounded-3xl text-[15px] leading-5 outline-none scroll-slim"
            />
            {editing ? (
              <IconButton icon={Check} label="Save edit" onClick={submit} iconClass="w-6 h-6 text-brand" />
            ) : text ? (
              <IconButton icon={Send} label="Send" onClick={submit} iconClass="w-6 h-6 text-brand" />
            ) : (
              <IconButton icon={Mic} label="Record voice message" onClick={() => setRecording(true)} iconClass="w-6 h-6" />
            )}
          </>
        )}
      </div>
      {camera && (
        <CameraCapture
          onClose={() => setCamera(false)}
          onCapture={(file) => {
            setCamera(false);
            onFiles([file]);
          }}
        />
      )}
    </div>
  );
}
