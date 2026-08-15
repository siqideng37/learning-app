"use client";
import { useEffect, useState } from "react";

interface NodeRow { id: string; name: string; type: string; plane: string; }
interface Detail {
  node: { name: string; type: string; plane: string; summary: string };
  edges: { relation: string; kind: string; description: string; sourceName: string; targetName: string }[];
}

export function NodesList() {
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<NodeRow[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);

  useEffect(() => {
    const url = search ? `/api/nodes?search=${encodeURIComponent(search)}` : "/api/nodes";
    fetch(url).then((r) => r.json()).then(setRows).catch(() => setRows([]));
  }, [search]);

  async function open(id: string) {
    const res = await fetch(`/api/nodes/${id}`);
    setDetail(res.ok ? await res.json() : null);
  }

  return (
    <div className="nodes">
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search nodes…"
        className="node-search"
      />
      <ul className="node-rows">
        {rows.map((n) => (
          <li key={n.id}>
            <button onClick={() => open(n.id)} className={`chip plane-${n.plane}`}>
              {n.name} · {n.type}
            </button>
          </li>
        ))}
      </ul>
      {detail && (
        <div className="node-detail">
          <h3>{detail.node.name} <span className="subtle">· {detail.node.type} · {detail.node.plane}</span></h3>
          {detail.node.summary && <p>{detail.node.summary}</p>}
          <ul>
            {detail.edges.map((e, i) => (
              <li key={i}>
                {e.sourceName} —<em>{e.relation}</em>→ {e.targetName}
                {e.kind === "inferred" && <span className="badge"> (inferred)</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
