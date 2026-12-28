import React, { useEffect, useId, useRef, useState } from 'react';

const MAX_RECORDING_SECONDS = 60;

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function getSupportedRecordingMimeType() {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
    return '';
  }
  for (const type of PREFERRED_MIME_TYPES) {
    if (window.MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function extensionFromMime(mimeType) {
  const base = String(mimeType || '').split(';')[0].toLowerCase();
  if (base.includes('mp4')) return 'm4a';
  if (base.includes('ogg')) return 'ogg';
  if (base.includes('wav')) return 'wav';
  if (base.includes('mpeg') || base.includes('mp3')) return 'mp3';
  return 'webm';
}

function formatTime(totalSeconds) {
  const clamped = Math.max(0, Math.min(MAX_RECORDING_SECONDS, totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function AudioRecorderCard({
  disabled,
  onAudioReady,
  onRecorderError,
}) {
  const fileInputId = useId();
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [lastAudioLabel, setLastAudioLabel] = useState('');

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const startTimeRef = useRef(0);
  const stoppingRef = useRef(false);

  const cleanupMedia = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, []);

  const stopRecording = () => {
    if (stoppingRef.current) return;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      stoppingRef.current = true;
      recorder.stop();
    }
  };

  const startRecording = async () => {
    if (disabled || isRecording) return;
    onRecorderError('');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onRecorderError(
        'Microphone recording is not supported in this browser. Please use the Upload audio file backup below.'
      );
      return;
    }

    if (typeof window.MediaRecorder === 'undefined') {
      onRecorderError(
        'Audio recording (MediaRecorder) is unavailable in this browser. Please upload an audio file instead.'
      );
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const reason = err?.message || 'Microphone permission was denied.';
      onRecorderError(
        `Could not access microphone: ${reason} You can still upload an audio file below.`
      );
      return;
    }

    mediaStreamRef.current = stream;
    chunksRef.current = [];
    stoppingRef.current = false;

    const chosenMimeType = getSupportedRecordingMimeType();
    let recorder;
    try {
      recorder = chosenMimeType
        ? new MediaRecorder(stream, { mimeType: chosenMimeType })
        : new MediaRecorder(stream);
    } catch (err) {
      cleanupMedia();
      onRecorderError(
        `Could not start audio recorder: ${err?.message || 'Unsupported recording format.'} Please upload an audio file instead.`
      );
      return;
    }

    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onerror = (event) => {
      cleanupMedia();
      setIsRecording(false);
      onRecorderError(
        `Recording error: ${event?.error?.message || 'Audio capture failed.'}`
      );
    };

    recorder.onstop = () => {
      const durationSecs = Math.max(
        1,
        Math.min(
          MAX_RECORDING_SECONDS,
          Math.round((Date.now() - startTimeRef.current) / 1000)
        )
      );
      cleanupMedia();
      setIsRecording(false);

      const finalMimeType =
        recorder.mimeType || chosenMimeType || chunksRef.current[0]?.type || 'audio/webm';
      const blob = new Blob(chunksRef.current, { type: finalMimeType });
      chunksRef.current = [];

      if (blob.size === 0) {
        onRecorderError('No audio was captured. Please try recording again.');
        return;
      }

      const ext = extensionFromMime(finalMimeType);
      const filename = `visit-note.${ext}`;
      setLastAudioLabel(`Recorded note (${durationSecs}s)`);
      onAudioReady({ blob, mimeType: finalMimeType, filename });
    };

    startTimeRef.current = Date.now();
    setElapsedSeconds(0);
    setIsRecording(true);
    recorder.start(250);

    timerRef.current = setInterval(() => {
      const seconds = Math.floor((Date.now() - startTimeRef.current) / 1000);
      if (seconds >= MAX_RECORDING_SECONDS) {
        setElapsedSeconds(MAX_RECORDING_SECONDS);
        stopRecording();
      } else {
        setElapsedSeconds(seconds);
      }
    }, 250);
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    // Reset input so choosing the same file again triggers onChange
    event.target.value = '';
    if (!file) return;

    onRecorderError('');
    setLastAudioLabel(`Uploaded file: ${file.name}`);
    onAudioReady({
      blob: file,
      mimeType: file.type || '',
      filename: file.name || 'uploaded-audio',
    });
  };

  return (
    <section className="card">
      <div>
        <h2 id="capture-heading">1. Speak or upload visit note</h2>
        <p className="helper-text">
          Speak the postnatal home-visit note in Telugu (up to 60 seconds). Or upload an audio file if the microphone is unavailable.
        </p>
      </div>

      {isRecording && (
        <div className="recording-status" role="status" aria-live="polite">
          <div className="recording-status-row">
            <span>
              <span className="rec-dot" aria-hidden="true" />
              Recording in progress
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
            className="button-primary"
            onClick={startRecording}
            disabled={disabled}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z" />
            </svg>
            Record (60s max)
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
            Stop &amp; Extract
          </button>
        )}

        <input
          id={fileInputId}
          type="file"
          accept="audio/*"
          className="visually-hidden"
          disabled={disabled || isRecording}
          onChange={handleFileChange}
        />
        <label
          htmlFor={fileInputId}
          className={`button-secondary${disabled || isRecording ? ' is-disabled' : ''}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z" />
          </svg>
          Upload audio file
        </label>
      </div>

      {lastAudioLabel && (
        <p className="file-meta">Current audio: {lastAudioLabel}</p>
      )}
    </section>
  );
}
