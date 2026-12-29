import React, { useId, useState } from 'react';

function scheduleHint(visitDay, schedule, sepsisCount) {
  if (sepsisCount === 1) return 'With one sign, the form says to visit the newborn every day.';
  const day = Number(/\d+/.exec(visitDay || '')?.[0]);
  const next = day && schedule?.days.find((d) => d > day);
  if (!next) return '';
  const gap = next - day;
  return `The form's next visit is Day ${next}, ${gap} ${gap === 1 ? 'day' : 'days'} after Day ${day} (page ${schedule.page}).`;
}

const showDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

export default function ConfirmCard({ ready, waitingFor, confirmed, onConfirm, onUnlock, draft, onDraft, onDraftEdit, drafting, error, nextVisit, onNextVisit, visitDay, schedule, sepsisCount, isReferral }) {
  const dateId = useId();
  const draftId = useId();
  const [copied, setCopied] = useState('');
  const hint = isReferral ? '' : scheduleHint(visitDay, schedule, sepsisCount);
  const fullText = draft ? `${draft.message}${nextVisit ? `\n\nNext visit planned: ${showDate(nextVisit)}` : ''}` : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied('Copied. Paste it into your message to the ANM.');
    } catch {
      setCopied('Could not copy. Select the text and copy it yourself.');
    }
  };

  return (
    <section className="card card-confirm">
      <div className="section-head">
        <span className="step-pill" aria-hidden="true">3</span>
        <h2>
          You decide <span className="heading-te" lang="te">మీ నిర్ణయం</span>
        </h2>
      </div>
      {!confirmed ? (
        <>
          <p className="helper-text">{ready ? 'Is everything above correct? No message is written until you confirm.' : waitingFor}</p>
          <button type="button" className="button-primary" disabled={!ready} onClick={onConfirm}>Confirm this record</button>
        </>
      ) : (
        <>
          <p className="confirmed-note">
            <span className="confirmed-check" aria-hidden="true">&#10003;</span>
            Record confirmed by you.
          </p>
          <div className="form-field">
            <label htmlFor={dateId}>Next visit date</label>
            <input id={dateId} type="date" value={nextVisit} onChange={(e) => { setCopied(''); onNextVisit(e.target.value); }} />
            {hint && <p className="helper-text">{hint}</p>}
          </div>
          <div className="recorder-actions">
            <button type="button" className="button-primary" onClick={() => { setCopied(''); onDraft(); }} disabled={drafting}>
              {drafting ? 'Writing the draft…' : draft ? 'Write it again' : isReferral ? 'Draft referral to ANM' : 'Draft update to ANM'}
            </button>
            <button type="button" className="button-secondary" onClick={onUnlock} disabled={drafting}>Change the record</button>
          </div>
          {error && <div className="alert-box alert-error" role="alert"><p className="alert-message">{error}</p></div>}
          {draft && (
            <div className="form-field">
              <label htmlFor={draftId}>{draft.type === 'referral' ? 'Referral draft' : 'Update draft'} (you can edit it)</label>
              <textarea id={draftId} className="draft-text" value={draft.message} onChange={(e) => { setCopied(''); onDraftEdit(e.target.value); }} />
              {nextVisit && <p className="helper-text">Added when you copy: Next visit planned: {showDate(nextVisit)}</p>}
              <button type="button" className="button-primary" onClick={copy}>Copy message</button>
              <p className="helper-text" role="status">{copied || 'SWAR never sends anything. You send it.'}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
