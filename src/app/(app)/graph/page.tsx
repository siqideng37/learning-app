import { NodesList } from "@/components/NodesList";

export default function GraphPage() {
  return (
    <section>
      <h1>Graph</h1>
      <p className="subtle">A list for now — the visual graph arrives in Plan 4.</p>
      <NodesList />
    </section>
  );
}
