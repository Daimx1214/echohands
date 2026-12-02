// Phrasebook data for the API-side suggestions — extracted from
// src/data/phrasebook.json (the canonical source; regenerate if it
// changes). Embedded as a .ts module (not a JSON import) so the
// serverless functions load under native Node ESM, which refuses bare
// JSON imports without an import attribute.
export interface PhraseEntry {
  after: string[];
  role: string;
  text: string;
}

export const PHRASES: PhraseEntry[] = [
  {
    "after": [],
    "role": "any",
    "text": "Hello, my name is"
  },
  {
    "after": [],
    "role": "any",
    "text": "I need help"
  },
  {
    "after": [
      "ME"
    ],
    "role": "any",
    "text": "I need help"
  },
  {
    "after": [
      "ME",
      "NEED"
    ],
    "role": "any",
    "text": "I need help"
  },
  {
    "after": [
      "ME",
      "NEED"
    ],
    "role": "any",
    "text": "I need water"
  },
  {
    "after": [
      "ME",
      "NEED"
    ],
    "role": "any",
    "text": "I need the doctor"
  },
  {
    "after": [
      "ME",
      "WANT"
    ],
    "role": "any",
    "text": "I want water"
  },
  {
    "after": [
      "ME",
      "WANT"
    ],
    "role": "any",
    "text": "I want food"
  },
  {
    "after": [
      "WHERE"
    ],
    "role": "any",
    "text": "Where is the toilet?"
  },
  {
    "after": [
      "WHERE"
    ],
    "role": "any",
    "text": "Where is the doctor?"
  },
  {
    "after": [
      "ME",
      "NEED"
    ],
    "role": "doctor",
    "text": "I need the doctor"
  },
  {
    "after": [
      "ME"
    ],
    "role": "doctor",
    "text": "I have pain"
  },
  {
    "after": [],
    "role": "doctor",
    "text": "I have pain"
  },
  {
    "after": [],
    "role": "doctor",
    "text": "I need medicine"
  },
  {
    "after": [
      "ME",
      "NEED"
    ],
    "role": "pharmacy",
    "text": "I need my medicine"
  },
  {
    "after": [],
    "role": "pharmacy",
    "text": "I need my prescription"
  },
  {
    "after": [
      "HOW_MUCH"
    ],
    "role": "pharmacy",
    "text": "How much is this medicine?"
  },
  {
    "after": [
      "ME",
      "NEED"
    ],
    "role": "school",
    "text": "I need help with this lesson"
  },
  {
    "after": [],
    "role": "school",
    "text": "I do not understand"
  },
  {
    "after": [
      "THANK_YOU"
    ],
    "role": "any",
    "text": "Thank you very much"
  },
  {
    "after": [
      "PLEASE"
    ],
    "role": "any",
    "text": "Please call my family"
  },
  {
    "after": [
      "EMERGENCY"
    ],
    "role": "any",
    "text": "Emergency, please call for help"
  }
];
