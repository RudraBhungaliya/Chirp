// Everything Chirpy knows. Add a topic here and it becomes answerable.
export const HELP_TOPICS = [
  {
    id: "start",
    question: "How do I start a chat?",
    keywords: ["start", "new", "chat", "conversation", "someone", "find", "people", "contact"],
    answer:
      "Tap the speech bubble with a plus above your chats, then pick a person. You can also just search for their name.",
  },
  {
    id: "group",
    question: "How do I make a group?",
    keywords: ["group", "groups", "members", "add", "team", "admin", "admins", "create", "make"],
    answer:
      "Tap New chat, then New group. Pick members, give it a name, and off you fly! Admins can manage members in the group's info.",
  },
  {
    id: "media",
    question: "How do I send photos or files?",
    keywords: ["photo", "photos", "image", "picture", "video", "audio", "file", "files", "document", "attach", "share", "camera", "send"],
    answer:
      "Tap the plus next to the message box. You can also drag files into the chat or paste a picture.",
  },
  {
    id: "voice",
    question: "How do I record a voice message?",
    keywords: ["voice", "record", "recording", "mic", "microphone", "note", "audio", "speak"],
    answer:
      "Tap the microphone next to the message box, talk (or sing!), then tap send. You can pause or bin it first.",
  },
  {
    id: "call",
    question: "How do I call someone?",
    keywords: ["call", "calls", "phone", "ring", "video", "voice"],
    answer:
      "Open a chat with one person and tap the phone or camera at the top. Group calls aren't available yet.",
  },
  {
    id: "status",
    question: "What is a status?",
    keywords: ["status", "story", "stories", "update", "updates", "views", "viewers"],
    answer:
      "A photo, video or text that vanishes after 24 hours. People you've chatted with can see it. Find it under the dashed circle.",
  },
  {
    id: "delete",
    question: "Can I edit or delete a message?",
    keywords: ["delete", "remove", "unsend", "undo", "mistake", "edit", "fix", "typo", "wrong", "change"],
    answer:
      "Yes! Point at the message and tap the little arrow. You can edit for 15 minutes, and delete for you or for everyone.",
  },
  {
    id: "ticks",
    question: "What do the ticks mean?",
    keywords: ["tick", "ticks", "check", "checks", "blue", "read", "delivered", "seen", "receipt", "receipts", "grey"],
    answer:
      "One tick: sent. Two ticks: delivered. Two blue ticks: read. A clock means it's waiting for your connection.",
  },
  {
    id: "react",
    question: "How do I reply or react?",
    keywords: ["reply", "quote", "react", "reaction", "emoji", "forward", "star", "like"],
    answer:
      "Point at a message and tap the little arrow to reply, react, forward or star it. Double-click is a quick reply.",
  },
  {
    id: "disappear",
    question: "Can messages disappear?",
    keywords: ["disappear", "disappearing", "vanish", "timer", "temporary", "secret", "expire"],
    answer:
      "Yes. Open the chat's info and choose 24 hours, 7 days or 90 days under Disappearing messages.",
  },
  {
    id: "block",
    question: "How do I block or mute someone?",
    keywords: ["block", "unblock", "mute", "annoying", "quiet", "silence", "notifications", "spam"],
    answer:
      "Mute from the arrow next to a chat in your list. To block, tap the person's name at the top of the chat and scroll down.",
  },
  {
    id: "profile",
    question: "How do I change my profile?",
    keywords: ["profile", "avatar", "username", "name", "bio", "about", "picture", "change", "privacy", "online", "theme", "dark", "light", "settings"],
    answer:
      "Open Settings, the gear on the left. Your photo, name, privacy and theme all live there.",
  },
  {
    id: "offline",
    question: "What if I lose connection?",
    keywords: ["offline", "connection", "internet", "lost", "wifi", "reconnect", "sync"],
    answer:
      "Keep typing! Your messages wait safely on this device and go out by themselves when you're back online.",
  },
];

const FALLBACK =
  "Chirp? I'm a small bird, so I only know about using this app. Try one of these:";

const words = (s) => s.toLowerCase().match(/[a-z]+/g) || [];

export const askChirpy = (question) => {
  const asked = new Set(words(question));
  if (["hi", "hello", "hey", "yo"].some((w) => asked.has(w)) && asked.size <= 3) {
    return { text: "Chirp chirp! Hello! What can I help you with?", suggest: true };
  }
  if (asked.has("thanks") || asked.has("thank")) {
    return { text: "Any time! *happy flapping*" };
  }
  let best = null;
  let bestScore = 0;
  for (const topic of HELP_TOPICS) {
    const score = topic.keywords.filter((k) => asked.has(k)).length;
    if (score > bestScore) [best, bestScore] = [topic, score];
  }
  return best ? { text: best.answer } : { text: FALLBACK, suggest: true };
};
