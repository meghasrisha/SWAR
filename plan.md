# SWAR build plan

SWAR (Speech-to-record for Worker-led ASHA Reporting) is a mobile-first web app. An ASHA health worker speaks a postnatal home-visit note in Telugu. SWAR turns it into a structured record, asks for anything missing, flags danger signs with a quoted guideline line, and drafts a referral after she confirms.

Read `research.md` for the reasons behind these decisions.

## Rules for the agent

1. Work on ONE phase at a time. Stop after each phase, say how to test it by hand, and wait for approval.
2. Read the existing code first. Do not break or rewrite anything that already works.
3. Every AI result must come from a real Gemini API call. No mock, sample or hardcoded results.
4. Call Gemini only from the server. Never log, print or commit the API key.
5. Never invent medical text. Use only the lines in `guideline.json`.
6. If something was not said, show "not mentioned". Never guess.
7. Do not draft a referral until the user taps Confirm. The server must enforce this too.
8. Store no audio, photos or records. No login, database, dashboard or chatbot.
9. Always show: "Decision support, not diagnosis. Synthetic data only."

## Stack

- React front end and Node.js server, deployed as ONE Cloud Run service
- Official Google Gen AI SDK for JavaScript (`@google/genai`)
- Server listens on `process.env.PORT`, default 8080, on host 0.0.0.0
- Environment variables: `GEMINI_API_KEY`, `GEMINI_MODEL`
- Use the model the existing app already uses successfully, unless the organizers name one
- `.env` must be in `.gitignore`, `.dockerignore` and `.gcloudignore`

If the existing project already has a working structure, keep it. Do not reorganize folders.

## Data shapes

Visit record:

```json
{
  "transcript_te": "string",
  "translation_en": "string",
  "visit_day": "string or not mentioned",
  "mother": {
    "condition": "symptoms reported | reported well | not mentioned",
    "symptoms": ["string"],
    "temperature": "string or not mentioned"
  },
  "newborn": {
    "condition": "symptoms reported | reported well | not mentioned",
    "symptoms": ["string"],
    "feeding": "string or not mentioned",
    "temperature": "string or not mentioned"
  },
  "evidence": { "mother.symptoms": "exact words from the transcript" }
}
```

`guideline.json` (the user supplies the real text):

```json
{
  "source": "PASTE: document title and year",
  "danger_signs": [
    { "id": "G1", "who": "mother or newborn", "page": "PASTE", "text": "PASTE EXACT LINE" }
  ],
  "checklist": [
    {
      "id": "C1",
      "field": "newborn.temperature",
      "page": "PASTE",
      "question_te": "PASTE: Telugu question checked by a Telugu speaker",
      "question_en": "PASTE"
    }
  ]
}
```

If any entry still contains "PASTE", the server must ignore that entry and the screen must say "Guideline not loaded" when no valid entries remain.

## Phase 1: Speak and extract

**Goal:** a Telugu voice note becomes an editable record.

- [ ] Record button with a 60-second limit, a timer and a Stop button
- [ ] Also allow uploading an audio file, as a backup if the microphone fails
- [ ] `POST /api/extract`: takes audio, returns the visit record
- [ ] Use Gemini structured output with a JSON schema, and validate the result on the server
- [ ] Show the Telugu transcript, English translation and editable record
- [ ] Show loading states, the real error message and a Retry button

**Test:** say "Day 3 visit. The mother has a fever. The baby is feeding less." in Telugu. The record matches, and temperature says "not mentioned".

## Phase 2: Deploy to Cloud Run

**Goal:** a public link that works on a phone.

- [ ] Add a production build and start command
- [ ] Add `GET /api/health`
- [ ] Deploy with public access, following the steps at the end of this file
- [ ] Confirm the key does not appear in the browser's page source or network responses

**Test:** open the link in an incognito window and on a phone using mobile data. Record a note.

Redeploy after every phase that passes its test.

## Phase 3: Danger-sign flags

**Goal:** each flag shows a real quoted line and page number.

- [ ] `POST /api/flags`: takes the record, returns `{ "matches": [{ "id": "G1", "reason": "string" }] }`
- [ ] Gemini receives the danger-sign list and returns matching IDs only
- [ ] The server discards unknown IDs, then adds the exact text and page from `guideline.json`
- [ ] Show a red card: "Possible danger sign", the quoted line, page and source
- [ ] If there are no matches, say "No listed danger sign matched. Use your own judgement." Never say "safe" or "healthy"
- [ ] If the user edits the record, clear old flags and check again

**Test:** run test notes A and B below.

## Phase 4: Confirm and referral

**Goal:** the human decides.

- [ ] Confirm button, enabled only after the flags check has finished
- [ ] `POST /api/referral`: takes the confirmed record, flags and `confirmed: true`. Return an error if it is not true
- [ ] Gemini drafts a short English message to the ANM, using only facts in the record
- [ ] Editable draft with a Copy button. SWAR never sends anything itself
- [ ] Next-visit date picker, set by the user
- [ ] Editing the record after confirming requires confirming again

**Test:** the draft cannot appear before Confirm. It contains no facts that are not in the record.

**This is the minimum version to submit.** Everything below makes it stand out.

## Phase 5: Ask-back (headline feature)

**Goal:** SWAR notices what is missing and asks for it.

- [ ] After extraction, the server finds checklist fields that are "not mentioned"
- [ ] Ask at most 2 questions, one at a time, using only the wording in `guideline.json`
- [ ] Show the question in Telugu and English, and play it aloud using Gemini text-to-speech
- [ ] If audio playback fails, the on-screen question still works
- [ ] `POST /api/answer`: takes the spoken answer, the question ID and the record. Updates only that field
- [ ] Add a Skip button. A skipped item stays "not mentioned"
- [ ] Run the flags check after the last answer

**Test:** run test note C below.

## Phase 6: Proof and polish (only if time is left)

- [ ] Tap a field to highlight the words it came from in the transcript
- [ ] Cream background `#FBF3E4`, dark teal `#0B3B3C`, saffron `#F4A300`, flag red `#C64524`
- [ ] Large buttons and text that work on a small phone
- [ ] "New visit" button that clears everything

## Test notes (made up, speak these in Telugu)

- **A, danger sign:** "Day 3 visit. The mother has a high fever. The baby is feeding less than yesterday."
- **B, no danger sign mentioned:** "Day 7 visit. The mother is eating and resting well. The baby is feeding well."
- **C, missing details:** "Day 3 visit. The mother is fine." Expect ask-back questions.

Expected flags depend on the real lines in `guideline.json`. Check the results against them.

Then record 10 varied notes. Count how many records are fully correct and report that number honestly.

## If time runs short

Cut in this order: Phase 6, then spoken audio in Phase 5, then the rest of Phase 5. Never cut Phases 1 to 4.
Stop adding features 90 minutes before the deadline. Use that time to test, deploy and rehearse.

## Cloud Run deployment steps

Needs a Google Cloud project with billing enabled and the `gcloud` command-line tool installed.

```
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud run deploy swar --source . --region asia-south1 --allow-unauthenticated
```

Then add the key without typing it in the terminal: Google Cloud Console > Cloud Run > swar > Edit and deploy new revision > Variables and secrets. Add `GEMINI_API_KEY` and `GEMINI_MODEL`, then deploy.

Before that step, the app must still start and show a clear "API key missing" message instead of crashing.

## Status, 29 Dec 2026

Phases 3 to 6 and the upload-button fix are written and tested. Where the code differs from the phases above, the code is correct:

- `server/rules.js` decides every number (temperatures, pads, one or two signs). Gemini only matches lines by id.
- One newborn sign from page 22 is amber. Two or more is red. Signs S1 to S3 ask "Is this new?"
- Ask-back asks at most 2 questions. Answers can be spoken, typed or skipped.
- Drafts are rejected if they contain a number that is not in the record, or a medicine.
- Run `npm test` before every deploy.
- Not built: photo upload.
