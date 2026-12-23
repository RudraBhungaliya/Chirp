// Everything Chirpy knows. Add a topic here and it becomes answerable.
export const HELP_TOPICS = [
  {
    id: "start",
    question: "How do I start a chat?",
    keywords: ["start", "new", "chat", "conversation", "message", "someone", "find", "people"],
    answer:
      "Pick anyone from the list on the left and type away! Use the search box at the top to find people by name or username.",
  },
  {
    id: "media",
    question: "How do I send photos or audio?",
    keywords: ["photo", "photos", "image", "picture", "video", "audio", "file", "document", "attach", "send", "share"],
    answer:
      "Open a chat and tap the paperclip next to the message box. Photos, videos, audio and documents all work.",
  },
  {
    id: "delete",
    question: "Can I delete a message?",
    keywords: ["delete", "remove", "unsend", "undo", "mistake"],
    answer: "Yes! Hover over a message you sent and tap the bin. It disappears for everyone in the chat.",
  },
  {
    id: "self",
    question: "Can I message myself?",
    keywords: ["myself", "self", "notes", "note", "remember", "you"],
    answer: "Sure! Open the chat marked “(You)”. It's a handy place for notes and links.",
  },
  {
    id: "profile",
    question: "How do I change my profile?",
    keywords: ["profile", "avatar", "username", "name", "bio", "about", "change", "edit"],
    answer: "Click your name at the bottom left, then Edit Profile. You can change your photo, name and about text.",
  },
  {
    id: "signin",
    question: "How do I sign in or out?",
    keywords: ["sign", "login", "log", "logout", "google", "account", "out", "in"],
    answer:
      "Use Login to Chirp at the bottom left to sign in with Google. Once you're in, click your name there to sign out.",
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
