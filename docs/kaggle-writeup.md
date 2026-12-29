## The problem

ASHA workers are India's community health workers. After a birth, they visit the home on days 3, 7, 14, 21, 28 and 42 to check the mother and baby. Under the 2014 national guidelines, an ASHA must submit two forms for each newborn to claim her payment.

Typing up a visit is slow, and a small missing detail can hide a danger sign.

## The solution

**SWAR lets her speak the visit in Telugu and get the record.**

1. **Speak:** she records a voice note of up to 60 seconds.
2. **Extract:** Gemini writes a structured record. Anything she did not say is marked "not mentioned".
3. **Check:** possible danger signs appear with the exact line and page from the official Home Visit Form.
4. **Ask back:** if an important detail is missing, SWAR asks for it aloud in Telugu.
5. **Confirm:** she reviews and edits everything. Nothing is drafted before she confirms.
6. **Refer:** SWAR drafts a message to the ANM (the nurse she reports to). She sends it herself.

## Why asking back matters

The form says one newborn danger sign means visit every day. Two signs on the same day mean refer immediately.

In the demo, the baby is feeding less. That is one sign, so the card is amber. SWAR notices the baby's temperature is missing and asks. The answer is 100 degrees. That makes two signs, and the card turns red.

**One question changes the outcome.**

## How I used Gemini

- **Audio understanding with structured output:** Telugu speech becomes a validated JSON record.
- **Danger-sign matching:** Gemini returns only the ids of matching form lines, never the medical text.
- **Text-to-speech:** asks the follow-up question in Telugu.
- **Spoken answers:** pulls one value out of a natural reply.
- **Drafting:** writes the ANM message from the confirmed record.

## Architecture

A React front end talks to a Node.js server on Google Cloud Run. The Gemini key stays on the server.

The main design choice is that **Gemini understands language and code makes the decisions**. Server code supplies the quoted lines and page numbers, compares temperatures and counts signs. It also rejects any draft containing a number that is not in the record.

18 automated tests cover these rules, including exact limits such as 99 F and 99.1 F.

I built it with AI coding tools, including Google Antigravity.

## How it is different

ASHABot answers ASHA workers' questions on WhatsApp. SWAR writes the visit record, cites the form and notices what is missing.

## Try it

No login is needed. Open the live link in Chrome, tap **Record** and say:

"మూడో రోజు విజిట్. తల్లికి జ్వరం ఉంది. పాప పాలు తక్కువ తాగుతోంది."

(Day 3 visit. The mother has a fever. The baby is drinking less milk.)

When SWAR asks for the baby's temperature, type `100`. You can also upload `test-audio/danger.wav` from the GitHub repository.

## Limits and next steps

SWAR is decision support, not diagnosis. It uses made-up data, stores no records, and checks 18 lines of the 2014 form. It has not been reviewed by a clinician or tested with ASHA workers yet. Those are the next steps, followed by the newer national guideline and more languages.
