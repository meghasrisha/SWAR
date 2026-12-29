import React, { useEffect, useId, useRef, useState } from 'react';
import { formatTime, useRecorder } from '../useRecorder.js';

export default function QuestionCard({ question, number, onSpoken, onTyped, onSkip }) {
  const typeId = useId();
  const audioRef = useRef(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [soundFailed, setSoundFailed] = useState(false);

  const { isRecording, elapsedSeconds, startRecording, stopRecording } = useRecorder({
    disabled: busy,
    name: 'answer',
    onRecorderError: setError,
    onAudioReady: async (audio) => {
      setBusy(true);
      setError('');
      try {
        await onSpoken(audio);
      } catch (err) {
        setError(err.message);
        setBusy(false);
      }
    },
  });

  // Browsers may block automatic sound; the button always works.
  useEffect(() => {
    audioRef.current?.play?.().catch(() => {});
  }, []);

  const play = () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    el.play().catch(() => setSoundFailed(true));
  };

  const record = () => {
    audioRef.current?.pause();
    startRecording();
  };

  return (
    <section className="card question" aria-labelledby={`${typeId}-h`}>
      <div className="question-kicker">
        <span className="question-dot" aria-hidden="true" />
        <h2 id={`${typeId}-h`}>SWAR is asking ({number} of up to 2) &middot; <span lang="te">ఒక చిన్న ప్రశ్న</span></h2>
      </div>
      <p className="question-te" lang="te">{question.question_te}</p>
      <p>{question.question_en}</p>
      <audio ref={audioRef} src={`/api/question-audio/${question.id}`} preload="auto" onError={() => setSoundFailed(true)} />

      <div className="recorder-actions">
        {isRecording ? (
          <button type="button" className="button-stop" onClick={stopRecording}>Stop ({formatTime(elapsedSeconds)})</button>
        ) : (
          <button type="button" className="button-accent" onClick={record} disabled={busy}>
            {busy ? 'Listening to your answer…' : 'Speak the answer'}
          </button>
        )}
        <button type="button" className="button-ghost" onClick={play} disabled={busy || isRecording || soundFailed}>
          {soundFailed ? 'Sound unavailable' : 'Hear question'}
        </button>
        <button type="button" className="button-ghost" onClick={onSkip} disabled={busy || isRecording}>Skip</button>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) onTyped(typed.trim()); }}>
        <label htmlFor={typeId}>Or type the answer</label>
        <div className="type-row">
          <input id={typeId} type="text" value={typed} onChange={(e) => setTyped(e.target.value)} disabled={busy || isRecording} autoComplete="off" />
          <button type="submit" className="button-accent button-small" disabled={busy || isRecording || !typed.trim()}>Save</button>
        </div>
      </form>
      {error && <p className="question-error" role="alert">{error}</p>}
      <p>From page {question.page} of the form: &ldquo;{question.text}&rdquo;</p>
    </section>
  );
}
