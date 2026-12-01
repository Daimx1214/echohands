# Spec: MCP Sign Dictionary — Requirements (EARS)

- WHEN an MCP client calls lookup_sign with a known word, the system SHALL return its id, gloss, category, description, animation flag, and fingerspelling letters.
- WHEN lookup_sign is called with an unknown word, the system SHALL return found:false with fingerspelling letters — never an error.
- WHEN list_signs is called with a category, the system SHALL return only that category's signs with a count.
- WHEN fingerspell is called, the system SHALL return the letters and a handshape description per letter.
- The server SHALL read the same src/data/signs.json as the web app (single source of truth) and validate all inputs with zod.
