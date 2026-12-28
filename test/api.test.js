import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

process.env.SWAR_NO_LISTEN = '1';
const { app } = await import('../server/index.js');
const { setClientForTests } = await import('../server/gemini.js');

let server, base, replies = [], calls = 0;
before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; ok(); }); }));
after(() => server.close());
setClientForTests({ models: { generateContent: async () => {
  calls += 1;
  const r = replies.shift();
  if (r instanceof Error) throw r;
  return { text: JSON.stringify(r) };
} } });
const post = async (path, body) => { const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return [r.status, await r.json()]; };
const record = { transcript_te: 'పాప పాలు తక్కువ తాగుతోంది.', translation_en: 'Baby drinks less milk.', visit_day: 'Day 3', mother: { condition: 'not mentioned', symptoms: [] }, newborn: { condition: 'symptoms reported', symptoms: [], feeding: 'feeding less', temperature: '100 F' } };

test('flags: verified words, unknown ids dropped', async () => {
  replies = [{ matches: [{ id: 'S2', evidence: 'పాలు తక్కువ తాగుతోంది' }, { id: 'S6', evidence: 'made up words' }, { id: 'X9', evidence: 'a' }] }];
  const [status, d] = await post('/api/flags', { record });
  assert.equal(status, 200);
  assert.deepEqual(d.matches.map((x) => [x.id, x.verified]), [['S2', true], ['S6', false]]);
  assert.equal(d.flags.level, 'refer');
});

test('referral is refused before Confirm, without calling Gemini', async () => {
  const n = calls;
  for (const confirmed of [undefined, false, 'true']) assert.equal((await post('/api/referral', { record, confirmed }))[0], 409);
  assert.equal(calls, n);
});

test('referral: an invented number is rejected, then retried', async () => {
  replies = [{ message: 'Namaste, 104 F' }, { message: 'Namaste, baby 100 F, page 22' }];
  const [status, d] = await post('/api/referral', { record, confirmed: true, matches: [{ id: 'S2', evidence: 'x' }] });
  assert.equal(status, 200);
  assert.equal(d.draft.type, 'referral');
  replies = [{ message: '104 F' }, { message: '105 F' }];
  assert.equal((await post('/api/referral', { record, confirmed: true }))[0], 502);
});

test('bad input and Gemini errors give clear messages', async () => {
  assert.equal((await post('/api/flags', {}))[0], 400);
  replies = [Object.assign(new Error('quota'), { status: 429 })];
  const [status, d] = await post('/api/flags', { record });
  assert.equal(status, 429);
  assert.match(d.error, /limit/);
  assert.equal((await fetch(base + '/api/question-audio/nope')).status, 404);
});
