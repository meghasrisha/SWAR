import { useEffect, useRef, useState } from 'react';

export const MAX_RECORDING_SECONDS = 60;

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

export function formatTime(totalSeconds) {
  const clamped = Math.max(0, Math.min(MAX_RECORDING_SECONDS, totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function useRecorder({ disabled, onAudioReady, onRecorderError, name = 'visit-note' }) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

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
      // Leaving the page or skipping a question discards the recording.
      const recorder = mediaRecorderRef.current;
      if (recorder) recorder.onstop = null;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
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
      const filename = `${name}.${ext}`;
      onAudioReady({ blob, mimeType: finalMimeType, filename, label: `Recorded note (${durationSecs}s)` });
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

  return { isRecording, elapsedSeconds, startRecording, stopRecording };
}
