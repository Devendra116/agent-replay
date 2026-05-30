import { useCallback, useState } from "react";
import { fullReplayUrl, type ReplayUrlState } from "../utils/urlState";

interface Props {
  urlState: ReplayUrlState;
}

export default function CopyUrlBar({ urlState }: Props) {
  const [copied, setCopied] = useState(false);

  const href = fullReplayUrl(urlState);

  const copy = useCallback(async () => {
    if (!urlState.thread) return;
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  }, [href, urlState.thread]);

  if (!urlState.thread) return null;

  return (
    <div className="share-bar shrink-0 flex items-center gap-3 px-4 py-2 border-b">
      <span className="chip text-[9px] shrink-0">⎘ share</span>
      <a
        href={href}
        className="flex-1 min-w-0 text-[11px] font-mono text-cyan-300/70 truncate hover:text-cyan-300 transition-colors"
        onClick={(e) => e.preventDefault()}
        title={href}
      >
        {href}
      </a>
      <button
        type="button"
        onClick={() => void copy()}
        className={`btn-ghost text-[11px] shrink-0 border ${
          copied ? "border-emerald-500/40 text-emerald-400" : "border-cyan-500/20"
        }`}
      >
        {copied ? "✓ Copied" : "Copy"}
      </button>
    </div>
  );
}
