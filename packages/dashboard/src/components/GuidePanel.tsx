interface Props {
  runEnabled: boolean;
}

export default function GuidePanel({ runEnabled }: Props) {
  return (
    <div className="max-w-lg mx-auto space-y-4 text-sm text-zinc-400">
      <h2 className="text-zinc-200 font-medium">How to use agent-replay</h2>
      <ol className="list-decimal list-inside space-y-2">
        <li>
          <span className="text-zinc-300">Runs</span> — original agent executions (left panel).
        </li>
        <li>
          <span className="text-zinc-300">Forks</span> — separate branches copied from a step.
        </li>
        <li>Select a run or fork, then pick a step in the timeline.</li>
        <li>
          Use <span className="text-zinc-300">Diff</span> to see what changed;{" "}
          <span className="text-zinc-300">State</span> shows the full snapshot.
        </li>
        <li>
          <span className="text-amber-400">Fork from here</span> — copy state to a new branch.
        </li>
        {runEnabled && (
          <li>
            <span className="text-indigo-400">Fork with instruction</span> — branch and tell the
            agent what to do differently.
          </li>
        )}
        <li>
          After fork &amp; run, open the <span className="text-amber-400">Forks</span> panel (not
          Runs), select your fork, then click the <span className="text-zinc-300">last step</span>{" "}
          and use the Diff tab to see what changed.
        </li>
      </ol>
      {!runEnabled && (
        <p className="text-xs text-zinc-500 border border-zinc-800 rounded-lg p-3">
          Start the server with a graph to enable Run:{" "}
          <code className="text-zinc-400">agent-replay dev --graph my_agent:build_graph</code>
        </p>
      )}
      <p className="text-xs text-zinc-600">
        Tip: hover a thread and click <span className="text-zinc-500">rename</span> for a friendly
        label. Same thread_id continues one timeline; forks always get a new id.
      </p>
    </div>
  );
}
