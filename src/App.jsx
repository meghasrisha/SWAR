import React, { useEffect, useState } from 'react';
import AudioRecorderCard from './components/AudioRecorderCard.jsx';
import VisitRecordEditor from './components/VisitRecordEditor.jsx';

export default function App() {
  const [apiKeyMissing, setApiKeyMissing] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [lastAudio, setLastAudio] = useState(null);
  const [record, setRecord] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && data.apiKeyConfigured === false) {
          setApiKeyMissing(true);
        }
      })
      .catch(() => {
        // Ignore startup check errors; real errors surface during extraction
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const extractAudio = async (audioPayload) => {
    if (!audioPayload) return;

    setLastAudio(audioPayload);
    setIsExtracting(true);
    setErrorMessage('');
    setStatusMessage('');

    try {
      const formData = new FormData();
      formData.append('audio', audioPayload.blob, audioPayload.filename || 'visit-note.webm');
      if (audioPayload.mimeType) {
        formData.append('mimeType', audioPayload.mimeType);
      }

      const response = await fetch('/api/extract', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const realError =
          typeof data?.error === 'string' && data.error.trim()
            ? data.error.trim()
            : `Extraction failed (HTTP ${response.status}).`;
        if (response.status === 503 && realError.toLowerCase().includes('api key missing')) {
          setApiKeyMissing(true);
        }
        throw new Error(realError);
      }

      if (!data?.record) {
        throw new Error('Server returned an unexpected response without a visit record.');
      }

      setApiKeyMissing(false);
      setRecord(data.record);
      setStatusMessage('Visit record extracted. Review and edit any fields below.');
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to extract visit record.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleRetry = () => {
    if (lastAudio) {
      extractAudio(lastAudio);
    } else {
      setErrorMessage('');
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="disclaimer-banner">
          Decision support, not diagnosis. Synthetic data only.
        </div>
        <div className="title-row">
          <h1>SWAR</h1>
          <p className="subtitle">
            Speech-to-record for Worker-led ASHA Postnatal Home Visits
          </p>
        </div>
      </header>

      <main>
        {apiKeyMissing && (
          <div className="alert-box alert-warning" role="alert">
            <p className="alert-title">API key missing</p>
            <p className="alert-message">
              Set <code>GEMINI_API_KEY</code> in the server environment and restart the server before extracting voice notes.
            </p>
          </div>
        )}

        <AudioRecorderCard
          disabled={isExtracting}
          onAudioReady={extractAudio}
          onRecorderError={(msg) => setErrorMessage(msg)}
        />

        {isExtracting && (
          <div className="loading-box">
            <p className="loading-title">
              Transcribing Telugu note and extracting visit record&hellip;
            </p>
            <progress aria-label="Extracting visit record with Gemini" />
          </div>
        )}

        <div className="visually-hidden" role="status" aria-live="polite">
          {statusMessage}
        </div>

        {errorMessage && (
          <div className="alert-box alert-error" role="alert">
            <p className="alert-title">Could not extract visit record</p>
            <p className="alert-message">{errorMessage}</p>
            <div>
              <button
                type="button"
                className="button-secondary button-small"
                onClick={handleRetry}
                disabled={isExtracting}
              >
                {lastAudio ? 'Retry extraction' : 'Dismiss'}
              </button>
            </div>
          </div>
        )}

        {record && (
          <VisitRecordEditor record={record} onChange={setRecord} />
        )}
      </main>

      <footer className="app-footer">
        <p>Decision support, not diagnosis. Synthetic data only.</p>
        <p>No audio or visit records are stored.</p>
      </footer>
    </div>
  );
}
