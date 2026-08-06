import { ChatView } from "@/components/ChatView";

export default function AskPage() {
  return (
    <section className="ask-page">
      <h1>Ask</h1>
      <p className="subtle">Ask a question or paste what you learned — it all becomes part of your graph.</p>
      <ChatView />
    </section>
  );
}
