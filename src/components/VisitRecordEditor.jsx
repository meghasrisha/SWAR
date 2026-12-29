import React, { useId, useState } from 'react';

const NOT_MENTIONED = 'not mentioned';
const CONDITION_OPTIONS = [
  'symptoms reported',
  'reported well',
  'not mentioned',
];

function isNotMentioned(value) {
  return String(value || '').trim().toLowerCase() === NOT_MENTIONED;
}

function Heard({ words }) {
  return words ? (
    <p className="heard">
      Heard: <q lang="te">{words}</q>
    </p>
  ) : null;
}

function ConditionRadioGroup({ legend, name, value, onChange }) {
  const groupId = useId();
  return (
    <fieldset className="condition-fieldset">
      <legend>
        {legend}
        {isNotMentioned(value) && (
          <span className="not-mentioned-badge">Not mentioned</span>
        )}
      </legend>
      <div className="radio-group">
        {CONDITION_OPTIONS.map((option) => {
          const optionId = `${groupId}-${option.replace(/\s+/g, '-')}`;
          return (
            <div key={option} className="radio-option">
              <input
                type="radio"
                id={optionId}
                name={name}
                value={option}
                checked={value === option}
                onChange={() => onChange(option)}
              />
              <label htmlFor={optionId}>{option}</label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

function SymptomListEditor({ label, personName, symptoms, onChange }) {
  const inputId = useId();
  const [newSymptom, setNewSymptom] = useState('');

  const handleAdd = () => {
    const trimmed = newSymptom.trim();
    if (!trimmed) return;
    onChange([...symptoms, trimmed]);
    setNewSymptom('');
  };

  const handleItemChange = (index, value) => {
    const next = symptoms.map((item, idx) => (idx === index ? value : item));
    onChange(next);
  };

  const handleRemove = (index) => {
    onChange(symptoms.filter((_, idx) => idx !== index));
  };

  const handleKeyDown = (event) => {
    if (event.nativeEvent?.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAdd();
    }
  };

  return (
    <div className="form-field">
      <div className="label-row">
        <label htmlFor={inputId}>{label}</label>
      </div>

      {symptoms.length === 0 ? (
        <p className="empty-symptoms">No symptoms were mentioned</p>
      ) : (
        <ul className="symptom-list" role="list">
          {symptoms.map((symptom, index) => (
            <li key={`${personName}-symptom-${index}`} className="symptom-row">
              <input
                type="text"
                name={`${personName}_symptom_${index}`}
                aria-label={`${personName} symptom ${index + 1}`}
                value={symptom}
                onChange={(e) => handleItemChange(index, e.target.value)}
              />
              <button
                type="button"
                className="button-small button-remove"
                aria-label={`Remove ${personName} symptom ${symptom || index + 1}`}
                onClick={() => handleRemove(index)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="symptom-add-row">
        <input
          id={inputId}
          type="text"
          name={`add_${personName}_symptom`}
          placeholder={`Add ${personName} symptom`}
          value={newSymptom}
          onChange={(e) => setNewSymptom(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="button-secondary button-small"
          onClick={handleAdd}
          disabled={!newSymptom.trim()}
        >
          Add
        </button>
      </div>
    </div>
  );
}

export default function VisitRecordEditor({ record, onChange, disabled }) {
  const transcriptId = useId();
  const translationId = useId();
  const visitDayId = useId();
  const motherTempId = useId();
  const motherBleedingId = useId();
  const newbornFeedingId = useId();
  const newbornTempId = useId();

  // Once a field is edited, the original words no longer prove it.
  const without = (key) => {
    const { [key]: _removed, ...rest } = record.evidence || {};
    return rest;
  };
  const heard = record.evidence || {};

  const updateField = (field, value) => {
    if (record[field] === value) return;
    onChange({ ...record, [field]: value, evidence: without(field) });
  };

  const updateNestedField = (group, field, value) => {
    if (record[group][field] === value) return;
    onChange({
      ...record,
      [group]: { ...record[group], [field]: value },
      evidence: without(`${group}.${field}`),
    });
  };

  const normalizeOnBlur = (value, apply) => {
    if (!String(value || '').trim()) {
      apply(NOT_MENTIONED);
    }
  };

  return (
    <section className="card">
      <div className="section-head">
        <span className="step-pill" aria-hidden="true">2</span>
        <div>
          <h2 id="record-heading">
            Visit record <span className="heading-te" lang="te">విజిట్ రికార్డు</span>
          </h2>
          <p className="helper-text">
            Check each field against what was said. Tap any field to correct it.
          </p>
        </div>
      </div>

      <form
        className="record-form"
        aria-labelledby="record-heading"
        onSubmit={(e) => e.preventDefault()}
      >
        <fieldset className="record-fieldset" disabled={disabled}>
          <legend>Transcript &amp; Translation <span className="legend-te" lang="te">&middot; విన్న మాటలు</span></legend>

          <div className="form-field">
            <label htmlFor={transcriptId}>Telugu transcript</label>
            <textarea
              id={transcriptId}
              name="transcript_te"
              lang="te"
              value={record.transcript_te}
              onChange={(e) => updateField('transcript_te', e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor={translationId}>English translation</label>
            <textarea
              id={translationId}
              name="translation_en"
              lang="en"
              value={record.translation_en}
              onChange={(e) => updateField('translation_en', e.target.value)}
            />
          </div>
        </fieldset>

        <fieldset className="record-fieldset" disabled={disabled}>
          <legend>Visit Details <span className="legend-te" lang="te">&middot; విజిట్ వివరాలు</span></legend>

          <div className="form-field">
            <div className="label-row">
              <label htmlFor={visitDayId}>Visit day</label>
              {isNotMentioned(record.visit_day) && (
                <span className="not-mentioned-badge">Not mentioned</span>
              )}
            </div>
            <input
              id={visitDayId}
              type="text"
              name="visit_day"
              value={record.visit_day}
              onChange={(e) => updateField('visit_day', e.target.value)}
              onBlur={(e) =>
                normalizeOnBlur(e.target.value, (val) => updateField('visit_day', val))
              }
            />
            <Heard words={heard.visit_day} />
          </div>
        </fieldset>

        <fieldset className="record-fieldset" disabled={disabled}>
          <legend>Mother <span className="legend-te" lang="te">&middot; తల్లి</span></legend>

          <ConditionRadioGroup
            legend="Mother condition"
            name="mother_condition"
            value={record.mother.condition}
            onChange={(next) => updateNestedField('mother', 'condition', next)}
          />

          <SymptomListEditor
            label="Mother symptoms"
            personName="mother"
            symptoms={record.mother.symptoms}
            onChange={(next) => updateNestedField('mother', 'symptoms', next)}
          />
          <Heard words={heard['mother.symptoms']} />

          <div className="form-field">
            <div className="label-row">
              <label htmlFor={motherTempId}>Mother temperature</label>
              {isNotMentioned(record.mother.temperature) && (
                <span className="not-mentioned-badge">Not mentioned</span>
              )}
            </div>
            <input
              id={motherTempId}
              type="text"
              name="mother_temperature"
              value={record.mother.temperature}
              onChange={(e) => updateNestedField('mother', 'temperature', e.target.value)}
              onBlur={(e) =>
                normalizeOnBlur(e.target.value, (val) =>
                  updateNestedField('mother', 'temperature', val)
                )
              }
            />
            <Heard words={heard['mother.temperature']} />
          </div>

          <div className="form-field">
            <div className="label-row">
              <label htmlFor={motherBleedingId}>Mother bleeding (pads changed in a day)</label>
              {isNotMentioned(record.mother.bleeding) && (
                <span className="not-mentioned-badge">Not mentioned</span>
              )}
            </div>
            <input
              id={motherBleedingId}
              type="text"
              name="mother_bleeding"
              value={record.mother.bleeding}
              onChange={(e) => updateNestedField('mother', 'bleeding', e.target.value)}
              onBlur={(e) =>
                normalizeOnBlur(e.target.value, (val) => updateNestedField('mother', 'bleeding', val))
              }
            />
            <Heard words={heard['mother.bleeding']} />
          </div>
        </fieldset>

        <fieldset className="record-fieldset" disabled={disabled}>
          <legend>Newborn <span className="legend-te" lang="te">&middot; పాప / బాబు</span></legend>

          <ConditionRadioGroup
            legend="Newborn condition"
            name="newborn_condition"
            value={record.newborn.condition}
            onChange={(next) => updateNestedField('newborn', 'condition', next)}
          />

          <SymptomListEditor
            label="Newborn symptoms"
            personName="newborn"
            symptoms={record.newborn.symptoms}
            onChange={(next) => updateNestedField('newborn', 'symptoms', next)}
          />
          <Heard words={heard['newborn.symptoms']} />

          <div className="form-field">
            <div className="label-row">
              <label htmlFor={newbornFeedingId}>Newborn feeding</label>
              {isNotMentioned(record.newborn.feeding) && (
                <span className="not-mentioned-badge">Not mentioned</span>
              )}
            </div>
            <input
              id={newbornFeedingId}
              type="text"
              name="newborn_feeding"
              value={record.newborn.feeding}
              onChange={(e) => updateNestedField('newborn', 'feeding', e.target.value)}
              onBlur={(e) =>
                normalizeOnBlur(e.target.value, (val) =>
                  updateNestedField('newborn', 'feeding', val)
                )
              }
            />
            <Heard words={heard['newborn.feeding']} />
          </div>

          <div className="form-field">
            <div className="label-row">
              <label htmlFor={newbornTempId}>Newborn temperature</label>
              {isNotMentioned(record.newborn.temperature) && (
                <span className="not-mentioned-badge">Not mentioned</span>
              )}
            </div>
            <input
              id={newbornTempId}
              type="text"
              name="newborn_temperature"
              value={record.newborn.temperature}
              onChange={(e) => updateNestedField('newborn', 'temperature', e.target.value)}
              onBlur={(e) =>
                normalizeOnBlur(e.target.value, (val) =>
                  updateNestedField('newborn', 'temperature', val)
                )
              }
            />
            <Heard words={heard['newborn.temperature']} />
          </div>
        </fieldset>
      </form>
    </section>
  );
}
