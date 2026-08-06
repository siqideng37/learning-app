"use client";
interface ThreadRow { id: string; title: string; }

export function ThreadHistory({
  threads, activeId, onSelect, onNew,
}: {
  threads: ThreadRow[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}) {
  return (
    <aside className="threads">
      <button className="new-thread" onClick={onNew}>+ New</button>
      <ul>
        {threads.map((t) => (
          <li key={t.id}>
            <button
              className={t.id === activeId ? "thread active" : "thread"}
              onClick={() => onSelect(t.id)}
            >
              {t.title || "Untitled"}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
