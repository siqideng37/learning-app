import { ConnectionsInbox } from "@/components/ConnectionsInbox";

export default function ConnectionsPage() {
  return (
    <section>
      <h1>Connections</h1>
      <p className="subtle">Surfaced links between things you&apos;ve learned, waiting to be explored.</p>
      <ConnectionsInbox />
    </section>
  );
}
