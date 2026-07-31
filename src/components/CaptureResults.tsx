interface Summary {
  createdCount: number;
  matchedCount: number;
  edgeCount: number;
  connectionCount: number;
  created: { name: string; type: string; plane: string }[];
  connections: { newNodeName: string; relatedNodeName: string; reason: string }[];
}

export function CaptureResults({ summary }: { summary: Summary }) {
  return (
    <div className="results">
      <p className="results-line">
        Added <strong>{summary.createdCount}</strong> new · matched{" "}
        <strong>{summary.matchedCount}</strong> · <strong>{summary.edgeCount}</strong> relationships ·{" "}
        <strong>{summary.connectionCount}</strong> connections flagged
      </p>
      <div className="chips">
        {summary.created.map((n) => (
          <span key={n.name} className={`chip plane-${n.plane}`}>{n.name} · {n.type}</span>
        ))}
      </div>
      {summary.connections.length > 0 && (
        <ul className="connections">
          {summary.connections.map((c, i) => (
            <li key={i}>💡 {c.newNodeName} ↔ {c.relatedNodeName} — {c.reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
