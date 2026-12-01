# Spec: Teach — Requirements (EARS)

- WHEN the user records 3-5 samples of a sign, the system SHALL store them only in on-device IndexedDB and make the sign recognisable in Conversation mode immediately.
- WHEN a new sign's mean similarity to an existing sign exceeds 0.9, the system SHALL warn about confusion before saving.
- WHEN storage is unavailable (private mode), the system SHALL disable saving with a clear message and keep the rest of the app working.
- WHEN the user exports, the system SHALL download all taught signs as one JSON file (the dataset recorder output).
- WHEN the user deletes a sign or all data, the system SHALL remove it from the gallery and storage.
