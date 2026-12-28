# SWAR research

Background for the coding agent and for the pitch. Items marked **[CHECK]** must be verified before they appear in the app or on a slide.

## The user

ASHAs (Accredited Social Health Activists) are community health workers in India. They visit homes, including after childbirth, to check on the mother and baby and refer them when something looks wrong. ANMs (Auxiliary Nurse Midwives) are among the health staff they refer to.

- India has 10.4 lakh+ ASHA workers. Source: government factsheet, Sept 2026 **[CHECK]**
- 64% of rural women cannot do basic smartphone tasks. Source: government survey, 2025 **[CHECK]**
  - This describes rural women in general, not ASHAs specifically. Do not claim it is about ASHAs.
- ASHAs record visits in both apps and paper registers **[CHECK]**
- "Each ASHA serves 1,000 to 2,500 people" has no source yet. Do not use it.

## The problem

Writing up a visit takes time, and typing is a poor fit for someone moving between homes. Details can be left out, and a missed danger sign can delay a referral.

## Home visits

- Government guidance schedules newborn home visits on days 3, 7, 14, 21, 28 and 42, with an extra day 1 visit for home births.
- ASHAs fill in a home-visit form and look for danger signs in the baby and problems in the mother.
- SWAR covers one visit type only: the postnatal home visit.

### Guideline sources

| Document | Use |
|---|---|
| [SSBSK Operational Guideline, 2026](https://nhm.gov.in/New-Update-2025-26/Guidelines/SSBSK/SSBSK_Operational%20Guidline_Final_06-08-2026.pdf) | Newer. Prefer it if it lists danger signs **[CHECK]** |
| [Home Based Newborn Care guidelines, revised 2014](https://medbox.org/index.php/dl/5e148832db60a2044c2d3cf4) | Home Visit Form on pages 19 to 22. Part E on page 22 covers signs of sepsis |

The danger-sign text has not been copied yet. A person must copy it word for word into `guideline.json` with page numbers. The agent must not write it from memory.

## Existing products

| Product | What it does | Gap SWAR fills |
|---|---|---|
| ASHABot (Khushi Baby with Microsoft Research) | Answers ASHAs' questions on WhatsApp. Piloted with 869 ASHAs in Udaipur | Does not write the visit record |
| Dendrite | Turns speech into structured fields | We found no cited guideline flags or ask-back for ASHAs **[CHECK]** |

Do not claim SWAR is the first or only product of its kind.

**One-line difference:** "ASHABot answers questions. SWAR writes the record."

## What makes SWAR stand out

1. **Ask-back:** it notices missing checklist items and asks for them in Telugu.
2. **Cited flags:** each flag shows the exact guideline line and page.
3. **Human decides:** nothing is drafted until the ASHA confirms.
4. **Honest gaps:** missing details say "not mentioned".

## Technical findings

- Gemini accepts audio and returns text or structured JSON.
- Google's `gemini-3.5-transcribe` model lists Telugu (te-IN), detects 85+ languages and handles mixed-language speech. It only transcribes, so a general Gemini model is still needed for the record and flags.
- Simplest design: one general Gemini model does transcription and extraction in a single call. Try the transcribe model only if Telugu accuracy is poor.
- The Files API is needed only for audio over 20 MB. A 60-second note is far smaller, so send it directly.
- Phones record in different audio formats. Send the recording's real MIME type and test on the actual demo phone.
- Microphone access needs HTTPS. Cloud Run links and localhost both work.
- Every visitor's Gemini calls use our API key, so limit recording length and avoid unnecessary calls.

Model names change. Check them against https://ai.google.dev/gemini-api/docs/models before coding.

## Risks

| Risk | What we do |
|---|---|
| Gemini mishears Telugu | Show the transcript, make every field editable, require confirmation |
| Gemini invents a detail | "Not mentioned" rule, JSON schema, show source words |
| Gemini invents a guideline | It returns IDs only. The server supplies the text |
| A danger sign is missed | Never say "safe". Tell the user to use their own judgement |
| Private health data | Made-up data only, nothing stored |
| Demo Wi-Fi fails | Phone hotspot and a labelled backup recording |

## Hackathon requirements

1. Live working software. No static mockups.
2. Real Gemini API calls. No hardcoded results.
3. A public Cloud Run link that judges can open.

The organizers' scoring criteria are not known.
