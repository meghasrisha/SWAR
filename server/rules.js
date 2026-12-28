// Pure rules. No Gemini calls here, so every decision can be tested exactly.
import fs from 'node:fs';

export const NOT_MENTIONED = 'not mentioned';
const isMissing = (v) => !String(v ?? '').trim() || String(v).trim().toLowerCase() === NOT_MENTIONED;

function hasPlaceholder(entry) {
  return JSON.stringify(entry).includes('PASTE');
}

export function loadGuideline(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    ...raw,
    danger_signs: (raw.danger_signs || []).filter((s) => !hasPlaceholder(s)),
    checklist: (raw.checklist || []).filter((c) => !hasPlaceholder(c)),
  };
}

const TELUGU_DIGITS = '౦౧౨౩౪౫౬౭౮౯';
const toLatinDigits = (t) => String(t ?? '').replace(/[౦-౯]/g, (d) => TELUGU_DIGITS.indexOf(d));
const numbersIn = (t) => (toLatinDigits(t).match(/\d+(?:\.\d+)?/g) || []).map(Number);

// A body temperature near 37 can only be Celsius and near 100 only Fahrenheit,
// so a missing unit is safe to work out. Anything else is "unclear".
export function parseTemperature(value) {
  if (isMissing(value)) return { status: 'missing' };
  const text = toLatinDigits(value).toLowerCase();
  const nums = numbersIn(text);
  if (nums.length !== 1) return { status: 'unclear' };
  const n = nums[0];
  const saysC = /celsius|centigrade|°\s*c|\d\s*c\b|సెల్సియస్|సెంటీగ్రేడ్/.test(text);
  const saysF = /fahrenheit|°\s*f|\d\s*f\b|ఫారెన్/.test(text);
  if (saysC && saysF) return { status: 'unclear' };
  const plausibleF = n >= 85 && n <= 112;
  const plausibleC = n >= 29 && n <= 45;
  if (plausibleF && !saysC) return { status: 'ok', value: n, unit: 'F' };
  if (plausibleC && !saysF) return { status: 'ok', value: n, unit: 'C' };
  return { status: 'unclear' };
}

const above = (t, f, c) => t.status === 'ok' && t.value > (t.unit === 'F' ? f : c);
const below = (t, f, c) => t.status === 'ok' && t.value < (t.unit === 'F' ? f : c);

export function parsePads(value) {
  if (isMissing(value)) return { status: 'missing' };
  const nums = numbersIn(value);
  if (nums.length !== 1 || !/pad|ప్యాడ్/i.test(value) && !/^\s*[\d౦-౯]+\s*$/.test(value)) {
    return { status: 'unclear' };
  }
  return { status: 'ok', value: nums[0] };
}

const saysFever = (list) =>
  list.some((s) => /fever|febrile|hot to touch|high temperature|జ్వర/i.test(s) && !/\b(no|without|not)\b/i.test(s));

const heavyBleeding = (m) =>
  [m.bleeding, ...m.symptoms].some(
    (s) => /bleed|రక్త/i.test(s) && !/\b(no|normal|not heavy)\b/i.test(s)
  ) || (!isMissing(m.bleeding) && /heavy|a lot|too much|excess|ఎక్కువ/i.test(m.bleeding));

export function evaluateFlags({ record, matches = [], newSigns = {}, guideline }) {
  const byId = new Map(guideline.danger_signs.map((s) => [s.id, s]));
  const found = new Map();
  const add = (id, evidence, verified = true) => {
    const sign = byId.get(id);
    if (sign && !found.has(id)) found.set(id, { ...sign, evidence, verified });
  };
  const needs = [];
  const { mother, newborn } = record;
  const mTemp = parseTemperature(mother.temperature);
  const bTemp = parseTemperature(newborn.temperature);
  const mFever = saysFever(mother.symptoms);
  const bFever = saysFever(newborn.symptoms);

  // Server-decided lines: never taken from Gemini.
  if (above(mTemp, 102, 38.9)) add('M2', `Mother's temperature: ${mother.temperature}`);
  if (above(bTemp, 99, 37.2)) {
    add('B3', `Baby's temperature: ${newborn.temperature}`);
    add('S5', `Baby's temperature: ${newborn.temperature}`);
  }
  if (below(bTemp, 97, 36.1)) add('B5', `Baby's temperature: ${newborn.temperature}`);
  const pads = parsePads(mother.bleeding);
  if (pads.status === 'ok' && pads.value > 5) add('M1', `Mother's bleeding: ${mother.bleeding}`);

  for (const m of matches) {
    const sign = byId.get(m?.id);
    if (!sign || sign.decided_by === 'server' || !String(m.evidence || '').trim()) continue;
    if (sign.needs_temperature) {
      if (above(mTemp, 100, 37.8)) add(m.id, m.evidence, m.verified !== false);
      else if (mTemp.status !== 'ok') {
        needs.push({ field: 'mother.temperature', text: `Foul smelling discharge was reported. Mother's temperature is needed to check the form's line on page ${sign.page}.` });
      } else {
        needs.push({ field: 'mother.symptoms', text: "Foul smelling discharge was reported without fever above 100 F. The form's line needs both, so discuss this with the ANM." });
      }
      continue;
    }
    add(m.id, m.evidence, m.verified !== false);
  }

  if (mTemp.status === 'unclear') needs.push({ field: 'mother.temperature', text: "Mother's temperature is unclear. Check the number and unit." });
  else if (mTemp.status === 'missing' && mFever) needs.push({ field: 'mother.temperature', text: 'Fever reported for the mother. Temperature needed.' });
  if (bTemp.status === 'unclear') needs.push({ field: 'newborn.temperature', text: "Baby's temperature is unclear. Check the number and unit." });
  else if (bTemp.status === 'missing' && bFever) needs.push({ field: 'newborn.temperature', text: 'Fever reported for the baby. Temperature needed.' });
  if (pads.status !== 'ok' && heavyBleeding(mother)) needs.push({ field: 'mother.bleeding', text: 'Bleeding reported for the mother. Number of pads changed in a day needed.' });

  const all = [...found.values()];
  const sepsisSigns = all
    .filter((s) => s.level === 'sepsis_sign')
    .map((s) => {
      const answer = s.must_be_new ? newSigns[s.id] || 'unsure' : undefined;
      return { ...s, new_answer: answer, counted: answer !== 'no' };
    });
  const count = sepsisSigns.filter((s) => s.counted).length;
  const rules = guideline.sepsis_rules;
  const rule = !rules || count === 0 ? null : count >= 2 ? rules.two_or_more : rules.exactly_one;
  const cards = all.filter((s) => s.level !== 'sepsis_sign');

  let level = 'none';
  if (cards.some((c) => c.level === 'refer') || rule?.level === 'refer') level = 'refer';
  else if (cards.length || sepsisSigns.length || needs.length) level = 'check';

  return {
    level,
    cards,
    sepsis: { count, signs: sepsisSigns, rule: rule ? { ...rule, page: rules.page } : null, newly_text: rules?.newly_developed?.text || '' },
    needs,
    source: guideline.source,
    guideline_loaded: guideline.danger_signs.length > 0,
  };
}

export const MAX_QUESTIONS = 2;

export function nextQuestion(record, guideline, askedIds = []) {
  if (askedIds.length >= MAX_QUESTIONS) return null;
  const { mother, newborn } = record;
  const score = {
    'newborn.temperature': newborn.condition === 'symptoms reported' ? 10 : 4,
    'mother.temperature': saysFever(mother.symptoms) ? 9 : 3,
    'newborn.feeding': newborn.condition === NOT_MENTIONED ? 8 : 2,
    'mother.bleeding': heavyBleeding(mother) ? 9.5 : 1,
  };
  const open = guideline.checklist.filter((c) => {
    if (askedIds.includes(c.id)) return false;
    const [who, key] = c.field.split('.');
    if (c.field === 'mother.bleeding' && heavyBleeding(mother)) return parsePads(mother.bleeding).status !== 'ok';
    return isMissing(record[who]?.[key]);
  });
  open.sort((a, b) => (score[b.field] || 0) - (score[a.field] || 0));
  return open[0] || null;
}

const clip = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const field = (v) => clip(v) || NOT_MENTIONED;
const CONDITIONS = ['symptoms reported', 'reported well', NOT_MENTIONED];

// The record comes back from the browser after editing, so never trust its shape.
export function cleanRecord(raw) {
  if (!raw || typeof raw !== 'object' || !raw.mother || !raw.newborn) return null;
  const list = (v) => (Array.isArray(v) ? v.map((s) => clip(s)).filter(Boolean).slice(0, 20) : []);
  const cond = (v) => (CONDITIONS.includes(v) ? v : NOT_MENTIONED);
  return {
    transcript_te: clip(raw.transcript_te, 4000),
    translation_en: clip(raw.translation_en, 4000),
    visit_day: field(raw.visit_day),
    mother: { condition: cond(raw.mother.condition), symptoms: list(raw.mother.symptoms), temperature: field(raw.mother.temperature), bleeding: field(raw.mother.bleeding) },
    newborn: { condition: cond(raw.newborn.condition), symptoms: list(raw.newborn.symptoms), feeding: field(raw.newborn.feeding), temperature: field(raw.newborn.temperature) },
    follow_up: (Array.isArray(raw.follow_up) ? raw.follow_up : []).slice(0, MAX_QUESTIONS).map((f) => ({ question_en: clip(f?.question_en), answer_te: clip(f?.answer_te, 1000), answer_en: clip(f?.answer_en, 1000) })),
  };
}
