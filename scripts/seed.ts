import { getDb } from "@/db/client";
import { seedOntology } from "@/db/ontology/registry";

async function main() {
  await seedOntology(getDb());
  console.log("Ontology seeded.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
