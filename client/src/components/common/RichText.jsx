// WhatsApp-style markup: *bold*, _italic_, ~strike~, `code`, ```block``` and links.
// Built as React nodes, never as HTML, so message text cannot inject markup.
const TOKEN =
  /```([\s\S]+?)```|`([^`\n]+)`|(https?:\/\/[^\s<]+|www\.[^\s<]+\.[^\s<]+)|(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])|(?<![\w_])_(?!\s)([^_\n]+?)(?<!\s)_(?![\w_])|(?<![\w~])~(?!\s)([^~\n]+?)(?<!\s)~(?![\w~])/g;

const Link = ({ url }) => {
  const trailing = /[.,!?;:'")\]]+$/.exec(url)?.[0] || "";
  const clean = trailing ? url.slice(0, -trailing.length) : url;
  return (
    <>
      <a
        href={clean.startsWith("www.") ? `https://${clean}` : clean}
        target="_blank"
        rel="noopener noreferrer"
        className="text-read hover:underline break-all"
      >
        {clean}
      </a>
      {trailing}
    </>
  );
};

const render = (text) => {
  const nodes = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    last = m.index + m[0].length;
    const key = m.index;
    const [, block, code, url, bold, italic, strike] = m;
    if (block) nodes.push(<code key={key} className="font-mono text-[13px] block my-1">{block}</code>);
    else if (code) nodes.push(<code key={key} className="font-mono text-[13px] px-1 rounded bg-black/15">{code}</code>);
    else if (url) nodes.push(<Link key={key} url={url} />);
    else if (bold) nodes.push(<strong key={key}>{render(bold)}</strong>);
    else if (italic) nodes.push(<em key={key}>{render(italic)}</em>);
    else nodes.push(<s key={key}>{render(strike)}</s>);
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
};

const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D|\p{Emoji_Modifier}|\p{Extended_Pictographic})*|\p{Regional_Indicator}{2}|\s){1,8}$/u;

export default function RichText({ text }) {
  const big = text.length <= 24 && ONLY_EMOJI.test(text);
  return (
    <p className={`whitespace-pre-wrap wrap-anywhere ${big ? "text-4xl leading-tight" : "text-[14.5px] leading-[1.35]"}`}>
      {render(text)}
    </p>
  );
}
