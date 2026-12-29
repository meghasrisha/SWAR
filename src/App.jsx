import React, { useCallback, useEffect, useRef, useState } from 'react';
import AudioRecorderCard from './components/AudioRecorderCard.jsx';
import ConfirmCard from './components/ConfirmCard.jsx';
import FlagsPanel from './components/FlagsPanel.jsx';
import QuestionCard from './components/QuestionCard.jsx';
import VisitRecordEditor from './components/VisitRecordEditor.jsx';

const NOT_MENTIONED = 'not mentioned';

async function api(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error('Could not reach the server. Check your internet connection and retry.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Request failed (HTTP ${response.status}).`);
  return data;
}

const postJson = (path, body) =>
  api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function audioForm({ blob, mimeType, filename }, extra = {}) {
  const form = new FormData();
  if (mimeType) form.append('mimeType', mimeType);
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  form.append('audio', blob, filename);
  return form;
}

export default function App() {
  const [apiKeyMissing, setApiKeyMissing] = useState(false);
  const [guide, setGuide] = useState(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [lastAudio, setLastAudio] = useState(null);
  const [record, setRecord] = useState(null);
  const [check, setCheck] = useState({ state: 'idle' });
  const [newSigns, setNewSigns] = useState({});
  const [question, setQuestion] = useState(null);
  const [asked, setAsked] = useState([]);
  const [confirmed, setConfirmed] = useState(false);
  const [draft, setDraft] = useState(null);
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [nextVisit, setNextVisit] = useState('');
  const checkRun = useRef(0);
  const draftRun = useRef(0);
  const visitRun = useRef(0);
  const editTimer = useRef(null);
  const resultRef = useRef(null);

  useEffect(() => {
    api('/api/status').then((d) => setApiKeyMissing(d.apiKeyConfigured === false)).catch(() => {});
    api('/api/guideline').then(setGuide).catch(() => {});
    return () => clearTimeout(editTimer.current);
  }, []);

  const clearDecision = () => {
    draftRun.current += 1;
    setConfirmed(false);
    setDraft(null);
    setDrafting(false);
    setDraftError('');
  };

  const askNext = useCallback(async (nextRecord, askedIds) => {
    const visit = visitRun.current;
    try {
      const { question: q } = await postJson('/api/next-question', { record: nextRecord, asked: askedIds });
      if (visit === visitRun.current) setQuestion(q);
    } catch {
      // Ask-back is a helper: the record and flags still work without it.
      if (visit === visitRun.current) setQuestion(null);
    }
  }, []);

  const runCheck = useCallback(async (nextRecord, signs) => {
    clearTimeout(editTimer.current);
    const run = ++checkRun.current;
    setCheck({ state: 'checking' });
    try {
      const data = await postJson('/api/flags', { record: nextRecord, newSigns: signs });
      if (run === checkRun.current) setCheck({ state: 'done', ...data });
    } catch (err) {
      if (run === checkRun.current) setCheck({ state: 'error', error: err.message });
    }
    return run === checkRun.current;
  }, []);

  const resetVisit = () => {
    visitRun.current += 1;
    checkRun.current += 1;
    clearTimeout(editTimer.current);
    clearDecision();
    setRecord(null);
    setCheck({ state: 'idle' });
    setNewSigns({});
    setQuestion(null);
    setAsked([]);
    setNextVisit('');
    setErrorMessage('');
  };

  const newVisit = () => {
    resetVisit();
    setLastAudio(null);
    window.scrollTo({ top: 0 });
  };

  const extractAudio = async (audio) => {
    resetVisit();
    const visit = visitRun.current;
    setLastAudio(audio);
    setIsExtracting(true);
    try {
      const data = await api('/api/extract', { method: 'POST', body: audioForm(audio) });
      if (visit !== visitRun.current) return;
      setApiKeyMissing(false);
      setRecord(data.record);
      setIsExtracting(false);
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: 'start' }));
      // Show the first result before SWAR asks, so the change after the answer is visible.
      await runCheck(data.record, {});
      if (visit === visitRun.current) await askNext(data.record, []);
    } catch (err) {
      if (visit === visitRun.current) setErrorMessage(err.message);
    } finally {
      setIsExtracting(false);
    }
  };

  const editRecord = (nextRecord) => {
    clearDecision();
    setRecord(nextRecord);
    checkRun.current += 1;
    setCheck({ state: 'checking' });
    clearTimeout(editTimer.current);
    editTimer.current = setTimeout(() => runCheck(nextRecord, newSigns), 1200);
  };

  const finishQuestion = (nextRecord) => {
    const askedIds = [...asked, question.id];
    setAsked(askedIds);
    setQuestion(null);
    askNext(nextRecord, askedIds);
  };

  const applyAnswer = (value, { evidence = '', followUp = null, isProblem = false } = {}) => {
    const [who, key] = question.field.split('.');
    const person = { ...record[who], [key]: value };
    if (isProblem && person.condition !== 'symptoms reported') person.condition = 'symptoms reported';
    const { [question.field]: _old, ...otherEvidence } = record.evidence || {};
    const nextRecord = {
      ...record,
      [who]: person,
      evidence: evidence ? { ...otherEvidence, [question.field]: evidence } : otherEvidence,
      follow_up: followUp ? [...(record.follow_up || []), followUp] : record.follow_up || [],
    };
    clearDecision();
    setRecord(nextRecord);
    runCheck(nextRecord, newSigns);
    finishQuestion(nextRecord);
    resultRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const spokenAnswer = async (audio) => {
    const visit = visitRun.current;
    const { answer } = await api('/api/answer', { method: 'POST', body: audioForm(audio, { questionId: question.id }) });
    if (visit !== visitRun.current) return;
    if (answer.value.toLowerCase() === NOT_MENTIONED) {
      throw new Error(`SWAR heard “${answer.transcript_te}” but no answer to this question. Try again, type it, or skip.`);
    }
    applyAnswer(answer.value, {
      evidence: answer.transcript_te,
      isProblem: answer.is_problem,
      followUp: { question_en: question.question_en, answer_te: answer.transcript_te, answer_en: answer.translation_en },
    });
  };

  const answerNew = async (id, value) => {
    const signs = { ...newSigns, [id]: value };
    clearDecision();
    setNewSigns(signs);
    const run = ++checkRun.current;
    const { matches } = check;
    try {
      const { flags } = await postJson('/api/evaluate', { record, matches, newSigns: signs });
      if (run === checkRun.current) setCheck({ state: 'done', matches, flags });
    } catch (err) {
      if (run === checkRun.current) setCheck({ state: 'error', error: err.message });
    }
  };

  const writeDraft = async () => {
    const run = ++draftRun.current;
    setDrafting(true);
    setDraftError('');
    try {
      const data = await postJson('/api/referral', { record, matches: check.matches, newSigns, confirmed });
      if (run === draftRun.current) setDraft(data.draft);
    } catch (err) {
      if (run === draftRun.current) setDraftError(err.message);
    } finally {
      if (run === draftRun.current) setDrafting(false);
    }
  };

  const checked = check.state === 'done';
  const waitingFor = question
    ? 'Answer or skip the question above first.'
    : check.state === 'error'
      ? 'Danger signs must be checked first. Tap Check again above.'
      : 'Waiting for the danger-sign check.';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="disclaimer-banner">Decision support, not diagnosis. Synthetic data only.</div>
        <div className="hero-card">
          <div className="muggu-strip" aria-hidden="true" />
          <div className="title-bar">
            <div className="brand-lockup">
              <span className="brand-mark" aria-hidden="true">
                <svg viewBox="0 0 40 40" width="38" height="38" fill="none">
                  <rect width="40" height="40" rx="11" fill="#0b3b3c" />
                  <path d="M20 5l2.2 2.2L20 9.4l-2.2-2.2L20 5z" fill="#f4a300" />
                  <path d="M11 18v8M17 13v16M23 11v20M29 17v9" stroke="#f4a300" strokeWidth="3" strokeLinecap="round" />
                  <circle cx="20" cy="35" r="1.7" fill="#fbf3e4" />
                </svg>
              </span>
              <div className="title-row">
                <h1>
                  SWAR <span className="title-te" lang="te">స్వర్</span>
                </h1>
                <p className="subtitle">
                  <span className="greeting-te" lang="te">నమస్తే! మాట్లాడండి, రికార్డు సిద్ధం</span>
                  <span className="subtitle-sep" aria-hidden="true">&middot;</span>
                  <span>Speak the visit. Get the record.</span>
                </p>
              </div>
            </div>
            {record && <button type="button" className="button-secondary button-small" onClick={newVisit}>New visit</button>}
          </div>
        </div>
      </header>

      <main>
        {apiKeyMissing && (
          <div className="alert-box alert-warning" role="alert">
            <p className="alert-title">API key missing</p>
            <p className="alert-message">Set <code>GEMINI_API_KEY</code> in the server environment, then restart the server.</p>
          </div>
        )}

        {!record && (
          <AudioRecorderCard
            disabled={isExtracting}
            audioLabel={lastAudio?.label}
            onAudioReady={extractAudio}
            onRecorderError={setErrorMessage}
          />
        )}

        {isExtracting && (
          <div className="loading-box" role="status">
            <p className="loading-title">Writing the visit record from your voice&hellip;</p>
            <progress aria-label="Extracting visit record with Gemini" />
          </div>
        )}

        {errorMessage && (
          <div className="alert-box alert-error" role="alert">
            <p className="alert-title">That did not work</p>
            <p className="alert-message">{errorMessage}</p>
            {lastAudio && (
              <div>
                <button type="button" className="button-secondary button-small" onClick={() => extractAudio(lastAudio)} disabled={isExtracting}>Retry</button>
              </div>
            )}
          </div>
        )}

        {record && (
          <>
            <div ref={resultRef}>
              <FlagsPanel
                flags={check.flags}
                checking={check.state === 'checking'}
                error={check.state === 'error' ? check.error : ''}
                newSigns={newSigns}
                onNewSign={answerNew}
                onRetry={() => runCheck(record, newSigns)}
                locked={confirmed}
              />
            </div>
            {question && (
              <QuestionCard
                key={question.id}
                question={question}
                number={asked.length + 1}
                onSpoken={spokenAnswer}
                onTyped={(value) => applyAnswer(value)}
                onSkip={() => finishQuestion(record)}
              />
            )}
            <VisitRecordEditor record={record} onChange={editRecord} disabled={confirmed} />
            <ConfirmCard
              ready={checked && !question}
              waitingFor={waitingFor}
              confirmed={confirmed}
              onConfirm={() => setConfirmed(true)}
              onUnlock={clearDecision}
              draft={draft}
              onDraft={writeDraft}
              onDraftEdit={(message) => setDraft({ ...draft, message })}
              drafting={drafting}
              error={draftError}
              nextVisit={nextVisit}
              onNextVisit={setNextVisit}
              visitDay={record.visit_day}
              schedule={guide?.visit_schedule}
              sepsisCount={check.flags?.sepsis.count}
              isReferral={check.flags?.level === 'refer'}
            />
          </>
        )}
      </main>

      <footer className="app-footer">
        <p>No audio or visit records are stored by SWAR. Audio is sent to Google Gemini to be processed.</p>
        {guide && <p>Checks {guide.line_count} lines from: {guide.source}. Not reviewed by a clinician.</p>}
      </footer>
    </div>
  );
}
