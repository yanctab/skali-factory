import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// the page's title and the section's heading come before the text's own
const headings: Components = { h1: "h3", h2: "h3", h3: "h4", h4: "h5", h5: "h6" };

type Props = {
  text: string;
  // where the file is in Gitea: its relative links lead from there
  from: string;
};

export function Markdown({ text, from }: Props) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={headings}
        urlTransform={(url) => {
          const safe = defaultUrlTransform(url);
          return safe && new URL(safe, from).href;
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
