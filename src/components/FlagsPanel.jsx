import React from 'react';

const NEW_OPTIONS = [
  ['yes', 'Yes, new'],
  ['no', 'No'],
  ['unsure', 'Not sure'],
];

function Sign({ sign, source, newSigns, onNewSign, disabled }) {
  return (
    <li className="sign">
      <p className="cite">{sign.who === 'mother' ? 'Mother' : 'Newborn'}: possible danger sign</p>
      <p className="quote">&ldquo;{sign.text}&rdquo;</p>
      {sign.action && <p>&ldquo;{sign.action}&rdquo;</p>}
      <p className="cite">Page {sign.page}, {source}</p>
      <p className="heard">
        {sign.verified ? 'From the record: ' : 'Exact words not found, please check: '}
        <q>{sign.evidence}</q>
      </p>
      {sign.must_be_new && (
        <fieldset className="is-new" disabled={disabled}>
          <legend>Is this new since the last visit?</legend>
          <div className="choice-row">
            {NEW_OPTIONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="choice button-small"
                aria-pressed={(newSigns[sign.id] || 'unsure') === value}
                onClick={() => onNewSign(sign.id, value)}
              >
                {label}
              </button>
            ))}
          </div>
          {!sign.counted && <p className="cite">Not counted, because it is not new. The form counts this sign only if it newly developed.</p>}
        </fieldset>
      )}
    </li>
  );
}

export default function FlagsPanel({ flags, checking, error, newSigns, onNewSign, onRetry, locked }) {
  if (error) {
    return (
      <div className="alert-box alert-error" role="alert">
        <p className="alert-title">Danger signs were not checked</p>
        <p className="alert-message">{error}</p>
        <div>
          <button type="button" className="button-secondary button-small" onClick={onRetry}>Check again</button>
        </div>
      </div>
    );
  }
  if (checking || !flags) {
    return (
      <div className="loading-box" role="status">
        <p className="loading-title">Checking the record against the official form&hellip;</p>
        <progress aria-label="Checking danger signs" />
      </div>
    );
  }
  if (!flags.guideline_loaded) {
    return <div className="alert-box alert-warning" role="alert"><p className="alert-title">Guideline not loaded</p></div>;
  }

  const { level, cards, sepsis, needs, source } = flags;
  const title = {
    refer: 'Possible danger sign: refer',
    check: 'Check this before you leave',
    none: 'No listed danger sign matched',
  }[level];
  const shortSource = source.split(',')[0];

  const levelBadge = {
    refer: 'Alert',
    check: 'Check',
    none: 'Checked',
  }[level];

  return (
    <section className={`card flags flags-${level}`} aria-live="polite" data-level={level}>
      <div className="flags-header">
        <span className={`flags-badge flags-badge-${level}`}>{levelBadge}</span>
        <h2>{title}</h2>
      </div>
      {level === 'none' && <p className="helper-text">Use your own judgement. SWAR checks only some lines of the form and can miss things.</p>}

      {sepsis.rule && (
        <div className="sign sign-rule">
          <p className="cite">
            {sepsis.count} newborn {sepsis.count === 1 ? 'sign' : 'signs'} on the form&rsquo;s list
          </p>
          <p className="quote">&ldquo;{sepsis.rule.text}&rdquo;</p>
          <p className="cite">Page {sepsis.rule.page}, {shortSource}</p>
        </div>
      )}

      {(cards.length > 0 || sepsis.signs.length > 0) && (
        <ul className="sign-list" role="list">
          {[...cards, ...sepsis.signs].map((sign) => (
            <Sign key={sign.id} sign={sign} source={shortSource} newSigns={newSigns} onNewSign={onNewSign} disabled={locked} />
          ))}
        </ul>
      )}

      {needs.length > 0 && (
        <div>
          <h3>Still needed</h3>
          <ul className="need-list">
            {needs.map((n) => <li key={n.text}>{n.text}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
