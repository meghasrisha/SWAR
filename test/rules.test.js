import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateFlags, loadGuideline, nextQuestion, parsePads, parseTemperature, cleanRecord } from '../server/rules.js';
import { checkDraft } from '../server/assist.js';

const guideline = loadGuideline(new URL('../guideline.json', import.meta.url));
const rec = (mother = {}, newborn = {}) => cleanRecord({
  transcript_te: 'x', translation_en: 'x', visit_day: 'Day 3',
  mother: { condition: 'reported well', symptoms: [], ...mother },
  newborn: { condition: 'reported well', symptoms: [], ...newborn },
});
const run = (record, matches = [], newSigns = {}) => evaluateFlags({ record, matches, newSigns, guideline });
const m = (...ids) => ids.map((id) => ({ id, evidence: 'words' }));
const ids = (f) => [...f.cards, ...f.sepsis.signs].map((s) => s.id).sort().join();

test('guideline has 18 real lines and 4 questions', () => {
  assert.equal(guideline.danger_signs.length, 18);
  assert.equal(guideline.checklist.length, 4);
});

test('baby temperature limits at 99 F and 37.2 C', () => {
  assert.equal(ids(run(rec({}, { temperature: '99 F' }))), '');
  assert.equal(ids(run(rec({}, { temperature: '99.1 F' }))), 'B3,S5');
  assert.equal(ids(run(rec({}, { temperature: '37.2 C' }))), '');
  assert.equal(ids(run(rec({}, { temperature: '37.3°C' }))), 'B3,S5');
  assert.equal(ids(run(rec({}, { temperature: '96.9 F' }))), 'B5');
  assert.equal(ids(run(rec({}, { temperature: '97 F' }))), '');
});

test('mother temperature limits at 102 F and 38.9 C', () => {
  assert.equal(run(rec({ temperature: '102 F' })).level, 'none');
  assert.equal(run(rec({ temperature: '102.1 F' })).level, 'refer');
  assert.equal(run(rec({ temperature: '38.9 C' })).level, 'none');
  assert.equal(run(rec({ temperature: '39 C' })).level, 'refer');
});

test('temperature parsing', () => {
  assert.deepEqual(parseTemperature('100'), { status: 'ok', value: 100, unit: 'F' });
  assert.equal(parseTemperature('37 డిగ్రీలు').unit, 'C');
  assert.equal(parseTemperature('౧౦౦ డిగ్రీలు').value, 100);
  for (const bad of ['high', '60', '99 or 100', '100 C', '1000 F']) assert.equal(parseTemperature(bad).status, 'unclear', bad);
  assert.equal(parseTemperature('not mentioned').status, 'missing');
});

test('one sepsis sign is a check, two is a referral', () => {
  const one = run(rec({}, { feeding: 'feeding less' }), m('S2'));
  assert.equal(one.level, 'check');
  assert.match(one.sepsis.rule.text, /only one sign/);
  const two = run(rec({}, { feeding: 'feeding less' }), m('S2', 'S6'));
  assert.equal(two.level, 'refer');
  assert.match(two.sepsis.rule.text, /at least two/);
});

test('demo: feeding less, then 100 F becomes a referral', () => {
  const before = run(rec({ symptoms: ['fever'] }, { feeding: 'feeding less' }), m('S2'));
  assert.equal(before.level, 'check');
  assert.match(before.needs[0].text, /Temperature needed/);
  const after = run(rec({ symptoms: ['fever'] }, { feeding: 'feeding less', temperature: '100' }), m('S2'));
  assert.equal(after.level, 'refer');
  assert.equal(after.sepsis.count, 2);
});

test('"not new" removes a sign from the count but never hides it', () => {
  const f = run(rec(), m('S2', 'S6'), { S2: 'no' });
  assert.equal(f.sepsis.count, 1);
  assert.equal(f.level, 'check');
  const only = run(rec(), m('S2'), { S2: 'no' });
  assert.equal(only.level, 'check');
  assert.equal(only.sepsis.signs.length, 1);
  assert.equal(run(rec(), m('S2', 'S6'), { S2: 'unsure' }).level, 'refer');
});

test('Gemini cannot set server-decided, unknown or evidence-free lines', () => {
  assert.equal(run(rec(), [...m('B3', 'M2', 'M1', 'ZZ'), { id: 'S6', evidence: '' }]).level, 'none');
});

test('duplicate matches count once', () => {
  assert.equal(run(rec(), m('S5', 'S5')).sepsis.count, 1);
  assert.equal(run(rec({}, { temperature: '100 F' }), m('S5')).sepsis.count, 1);
});

test('foul discharge needs a temperature above 100 F', () => {
  assert.equal(run(rec({ temperature: '100.1 F' }), m('M3')).level, 'refer');
  assert.equal(run(rec({ temperature: '100 F' }), m('M3')).level, 'check');
  assert.equal(run(rec(), m('M3')).level, 'check');
});

test('bleeding: more than 5 pads', () => {
  assert.equal(run(rec({ bleeding: '5 pads a day' })).level, 'none');
  assert.equal(run(rec({ bleeding: '6 pads a day' })).level, 'refer');
  assert.equal(run(rec({ bleeding: 'heavy bleeding' })).level, 'check');
  assert.equal(run(rec({ symptoms: ['heavy bleeding'] })).level, 'check');
  assert.equal(run(rec({ bleeding: 'no bleeding' })).level, 'none');
  assert.equal(parsePads('4 or 6 pads').status, 'unclear');
});

test('denied fever does not ask for a temperature', () => {
  assert.equal(run(rec({ symptoms: ['no fever'] })).needs.length, 0);
});

test('ask-back picks the most useful question, at most two', () => {
  const r = rec({ condition: 'symptoms reported', symptoms: ['fever'] }, { condition: 'symptoms reported', feeding: 'feeding less' });
  assert.equal(nextQuestion(r, guideline).id, 'C1');
  assert.equal(nextQuestion(r, guideline, ['C1']).id, 'C2');
  assert.equal(nextQuestion(r, guideline, ['C1', 'C2']), null);
  assert.equal(nextQuestion(rec({}, { condition: 'not mentioned' }), guideline).id, 'C3');
  assert.equal(nextQuestion(rec({ symptoms: ['heavy bleeding'] }), guideline).id, 'C4');
});

test('drafts with invented numbers or medicines are rejected', () => {
  assert.equal(checkDraft('Temperature 100 F', '{"t":"100 F"}'), null);
  assert.equal(checkDraft('Temperature 101 F', '{"t":"100 F"}'), 'number');
  assert.equal(checkDraft('Give paracetamol', '{}'), 'medicine');
  assert.equal(checkDraft('', '{}'), 'empty');
});
