import React, { useRef } from 'react';
import { MAX_RECORDING_SECONDS, formatTime, useRecorder } from '../useRecorder.js';

export default function AudioRecorderCard({ disabled, audioLabel, onAudioReady, onRecorderError }) {
  const fileInputRef = useRef(null);
  const { isRecording, elapsedSeconds, startRecording, stopRecording } = useRecorder({
    disabled,
    onAudioReady,
    onRecorderError,
  });

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    // Reset input so choosing the same file again triggers onChange
    event.target.value = '';
    if (!file) return;

    onRecorderError('');
    onAudioReady({
      blob: file,
      mimeType: file.type || '',
      filename: file.name || 'uploaded-audio',
      label: `Uploaded file: ${file.name}`,
    });
  };

  return (
    <section className="card card-recorder">
      <div className="section-head">
        <span className="step-pill" aria-hidden="true">1</span>
        <div>
          <h2 id="capture-heading">
            Speak or upload visit note <span className="heading-te" lang="te">విజిట్ మాటలు చెప్పండి</span>
          </h2>
          <p className="helper-text">
            Speak in Telugu for up to 60 seconds, or upload an audio file. Use made-up details only.
          </p>
        </div>
      </div>

      {isRecording && (
        <div className="recording-status" role="status" aria-live="polite">
          <div className="recording-status-row">
            <span className="rec-label">
              <span className="voice-bars" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </span>
              Recording &middot; <span lang="te">వింటున్నాం…</span>
            </span>
            <span className="timer-readout">
              {formatTime(elapsedSeconds)} / 01:00
            </span>
          </div>
          <progress
            className="recording-progress"
            max={MAX_RECORDING_SECONDS}
            value={elapsedSeconds}
            aria-label="Recording elapsed time out of 60 seconds"
          />
        </div>
      )}

      <div className="recorder-actions">
        {!isRecording ? (
          <button
            type="button"
            className="button-record"
            onClick={startRecording}
            disabled={disabled}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z" />
            </svg>
            <span>
              Record (60s max) <span className="btn-te" lang="te">&middot; మాట్లాడండి</span>
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="button-stop"
            onClick={stopRecording}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
            <span>
              Stop &amp; Extract <span className="btn-te" lang="te">&middot; ఆపండి</span>
            </span>
          </button>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          hidden
          onChange={handleFileChange}
        />
        <button
          type="button"
          className="button-secondary"
          disabled={disabled || isRecording}
          onClick={() => fileInputRef.current?.click()}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z" />
          </svg>
          Upload audio file
        </button>
      </div>

      {!isRecording && !audioLabel && (
        <p className="sample-tip">
          <span className="sample-tip-label" lang="te">ఉదాహరణ:</span>{' '}
          <span lang="te">&ldquo;మూడో రోజు విజిట్. తల్లికి జ్వరం ఉంది. పాప పాలు తక్కువ తాగుతోంది.&rdquo;</span>
        </p>
      )}

      {audioLabel && (
        <p className="file-meta">Current audio: {audioLabel}</p>
      )}
    </section>
  );
}
