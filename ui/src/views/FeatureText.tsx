import { useState } from "react";
import { Markdown } from "../app/Markdown";
import { openingOf } from "../domain/features";

type Props = { text: string; from: string };

// the first part of a feature's text, and the whole of it when asked for
export function FeatureText({ text, from }: Props) {
  const [whole, setWhole] = useState(false);
  const opening = openingOf(text);
  return (
    <>
      <Markdown text={whole ? text : opening} from={from} />
      {opening !== text && (
        <button
          type="button"
          aria-expanded={whole}
          onClick={() => setWhole(!whole)}
          className="mt-4 h-10 cursor-pointer rounded-lg border border-strong px-4 hover:bg-hover"
        >
          {whole ? "Show less" : "Read the whole text"}
        </button>
      )}
    </>
  );
}
