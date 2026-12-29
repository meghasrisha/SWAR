# SWAR (స్వర్): speak the visit, get the record

SWAR is a voice-first web app for ASHA community health workers in India. She speaks a postnatal home-visit note in Telugu. SWAR writes the visit record, asks for missing details, flags possible danger signs with the official line and page number, and drafts a message to the ANM after she confirms.

**Live app:** https://swar-14809352420.asia-south1.run.app

> Decision support, not diagnosis. Use made-up data only. Not reviewed by a clinician.

![Architecture](docs/architecture.png)

## Try it in one minute

No login is needed. Use Chrome and allow the microphone.

1. Tap **Record** and say: "మూడో రోజు విజిట్. తల్లికి జ్వరం ఉంది. పాప పాలు తక్కువ తాగుతోంది." You can also upload `test-audio/danger.wav`.
2. An amber card appears: one newborn danger sign.
3. SWAR asks for the baby's temperature in Telugu. Say it, or type `100`.
4. The card turns red: two signs, refer.
5. Confirm the record, then draft the referral.

## How it works

| Step | Who decides |
|---|---|
| Telugu audio to structured JSON record | Gemini |
| Match the record to form lines, returning ids only | Gemini |
| Quoted text, page numbers, temperature limits, counting signs | Server code (`server/rules.js`) |
| Which missing detail to ask about | Server code |
| Ask the question aloud in Telugu | Gemini text-to-speech |
| Understand the spoken answer | Gemini |
| Approve the record | The ASHA |
| Draft the ANM message | Gemini, then checked by server code |

Drafts are rejected if they contain a number that is not in the record, or a medicine name that is not in it.

## Run it locally

Needs Node.js 22 and a Gemini API key.

```
npm install
npm run build
npm start
```

Create a file named `.env` first. Never commit it.

```
GEMINI_API_KEY=your_key
GEMINI_MODEL=a Gemini model that accepts audio
```

Open http://localhost:8080. Run the tests with `npm test`.

## Deploy to Cloud Run

```
gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT/REPOSITORY/swar
gcloud run deploy swar --image REGION-docker.pkg.dev/PROJECT/REPOSITORY/swar --region REGION --allow-unauthenticated
```

Then add `GEMINI_API_KEY` and `GEMINI_MODEL` as environment variables in the Cloud Run console.

## Stack

React, Vite, Node.js, Express, Gemini API (`@google/genai`), Google Cloud Run.

## Limits

- One language (Telugu) and one visit type (postnatal home visit).
- Checks 18 lines from the 2014 form, not all of it. It can miss things.
- SWAR stores no audio or records. Audio is sent to Google Gemini for processing.

## Guideline source

Home Based Newborn Care Operational Guidelines (Revised 2014), Ministry of Health and Family Welfare, Government of India. Annexure 1c, Home Visit Form.
