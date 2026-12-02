// Sign data for the API-side sentence rules — ONLY the fields they use
// (id/gloss/english), extracted from src/data/signs.json. The src JSON is
// the canonical source; regenerate this file if its id/gloss/english
// values change. Embedded as a .ts module (not a JSON import) so the
// serverless functions load under native Node ESM, which refuses bare
// JSON imports without an import attribute.
export interface SignEntry {
  id: string;
  gloss: string;
  english: string;
}

export const SIGNS: SignEntry[] = [
  {
    "id": "hello",
    "gloss": "HELLO",
    "english": "hello"
  },
  {
    "id": "goodbye",
    "gloss": "GOODBYE",
    "english": "goodbye"
  },
  {
    "id": "yes",
    "gloss": "YES",
    "english": "yes"
  },
  {
    "id": "no",
    "gloss": "NO",
    "english": "no"
  },
  {
    "id": "please",
    "gloss": "PLEASE",
    "english": "please"
  },
  {
    "id": "thank_you",
    "gloss": "THANK YOU",
    "english": "thank you"
  },
  {
    "id": "sorry",
    "gloss": "SORRY",
    "english": "sorry"
  },
  {
    "id": "help",
    "gloss": "HELP",
    "english": "help"
  },
  {
    "id": "emergency",
    "gloss": "EMERGENCY",
    "english": "emergency"
  },
  {
    "id": "doctor",
    "gloss": "DOCTOR",
    "english": "doctor"
  },
  {
    "id": "medicine",
    "gloss": "MEDICINE",
    "english": "medicine"
  },
  {
    "id": "pain",
    "gloss": "PAIN",
    "english": "pain"
  },
  {
    "id": "water",
    "gloss": "WATER",
    "english": "water"
  },
  {
    "id": "food",
    "gloss": "FOOD",
    "english": "food"
  },
  {
    "id": "toilet",
    "gloss": "TOILET",
    "english": "toilet"
  },
  {
    "id": "family",
    "gloss": "FAMILY",
    "english": "family"
  },
  {
    "id": "mother",
    "gloss": "MOTHER",
    "english": "mother"
  },
  {
    "id": "father",
    "gloss": "FATHER",
    "english": "father"
  },
  {
    "id": "friend",
    "gloss": "FRIEND",
    "english": "friend"
  },
  {
    "id": "name",
    "gloss": "NAME",
    "english": "name"
  },
  {
    "id": "me",
    "gloss": "ME",
    "english": "me"
  },
  {
    "id": "you",
    "gloss": "YOU",
    "english": "you"
  },
  {
    "id": "need",
    "gloss": "NEED",
    "english": "need"
  },
  {
    "id": "want",
    "gloss": "WANT",
    "english": "want"
  },
  {
    "id": "where",
    "gloss": "WHERE",
    "english": "where"
  },
  {
    "id": "when",
    "gloss": "WHEN",
    "english": "when"
  },
  {
    "id": "how_much",
    "gloss": "HOW MUCH",
    "english": "how much"
  },
  {
    "id": "call",
    "gloss": "CALL",
    "english": "call"
  },
  {
    "id": "home",
    "gloss": "HOME",
    "english": "home"
  },
  {
    "id": "school",
    "gloss": "SCHOOL",
    "english": "school"
  }
];
