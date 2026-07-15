export const SEED_NODE_TYPES = [
  { name: "Place", plane: "world", description: "A location or region." },
  { name: "Person", plane: "world", description: "A human individual." },
  { name: "Organization", plane: "world", description: "A group or institution." },
  { name: "Event", plane: "world", description: "Something that happened." },
  { name: "Object", plane: "world", description: "A physical or abstract thing." },
  { name: "Concept", plane: "world", description: "An idea or abstraction." },
  { name: "Word", plane: "language", description: "A lexical term." },
  { name: "Root", plane: "language", description: "A morpheme or word root." },
  { name: "Language", plane: "language", description: "A human language." },
] as const;

export const SEED_RELATION_TYPES = [
  { name: "has_name", description: "Referent to its lexical name." },
  { name: "contains_root", description: "A word contains a root/morpheme." },
  { name: "located_in", description: "A place is within another place." },
  { name: "derived_from", description: "Etymological or causal derivation." },
  { name: "part_of", description: "Component or membership relationship." },
];
