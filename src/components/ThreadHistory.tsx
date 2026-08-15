"use client";
interface ThreadRow { id: string; title: string; }

export function ThreadHistory({
  threads, activeId, onSelect, onNew, onDelete,
}: {
  threads: ThreadRow[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <aside className="threads">
      <button className="new-thread" onClick={onNew}>+ New</button>
      <ul>
        {threads.map((t) => (
          <li key={t.id} className="thread-row">
            <button
              className={t.id === activeId ? "thread active" : "thread"}
              onClick={() => onSelect(t.id)}
            >
              {t.title || "Untitled"}
            </button>
            <button
              className="thread-delete"
              aria-label="Delete thread"
              title="Delete thread"
              onClick={() => onDelete(t.id)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
