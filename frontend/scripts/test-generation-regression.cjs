// Run with: node --test scripts/test-generation-regression.cjs
// Uses installed TypeScript to load only the dependency-free generator modules.
const fs = require('node:fs');
const ts = require('typescript');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const previous = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
};
const { parseTestInput, generateTest, validateQuestions } = require('../src/lib/ai/testGeneration.ts');
const { getModel } = require('../src/lib/ai/models.ts');
const { chatCompletion } = require('../src/lib/ai/openrouter.ts');
const { makeTestBurstLimiter, verifyTestAccess } = require('../src/lib/ai/testAccess.ts');
require.extensions['.ts'] = previous;
const input = parseTestInput({ subject: 'CS', topic: 'Arrays', questionCount: 5 });
const questions = Array.from({length: 5}, (_, i) => ({
  text: 'Question '+i, options: ['A','B','C','D'], correctIndex: i % 4,
  explanation: 'An explanation.', category: 'Conceptual',
}));
const response = { text: JSON.stringify({questions}), model: 'mock' };

test('practice access requires a verified enabled Firebase account', async () => {
  const token = 'sample.header.signature';
  let sent = 0;
  const lookup = async (url, options) => {
    sent++;
    assert.equal(url.origin, 'https://identitytoolkit.googleapis.com');
    assert.deepEqual(JSON.parse(options.body), { idToken: token });
    return Response.json({ users: [{ localId: 'student-1' }] });
  };
  assert.deepEqual(await verifyTestAccess(null, 'test-key', lookup), { status: 401 });
  assert.deepEqual(await verifyTestAccess('not-a-bearer', 'test-key', lookup), { status: 401 });
  assert.deepEqual(await verifyTestAccess(`Bearer ${token}`, undefined, lookup), { status: 503 });
  assert.equal(sent, 0);
  assert.deepEqual(await verifyTestAccess(`Bearer ${token}`, 'test-key', lookup), { status: 200, uid: 'student-1' });
  assert.deepEqual(await verifyTestAccess(`Bearer ${token}`, 'test-key', async () =>
    Response.json({ users: [{ localId: 'student-1', disabled: true }] })), { status: 401 });
  assert.deepEqual(await verifyTestAccess(`Bearer ${token}`, 'test-key', async () =>
    new Response(null, { status: 503 })), { status: 503 });
});

test('practice burst gate is per account and resets after one minute', () => {
  const allow = makeTestBurstLimiter();
  for (let i = 0; i < 6; i++) assert.equal(allow('user-1', 0), true);
  assert.equal(allow('user-1', 59_999), false);
  assert.equal(allow('user-2', 59_999), true);
  assert.equal(allow('user-1', 60_000), true);
});


test('dedicated key enables the fast test model without changing other model defaults', () => {
  const keys = ['OPENROUTER_TEST_API_KEY', 'OPENROUTER_MODEL_TEST', 'OPENROUTER_MODEL'];
  const saved = keys.map(k => process.env[k]);
  try {
    keys.forEach(k => delete process.env[k]);
    const doubt = getModel('doubt');
    assert.equal(getModel('test'), 'openrouter/free');
    process.env.OPENROUTER_TEST_API_KEY = 'dummy-not-a-real-key';
    assert.equal(getModel('test'), 'google/gemini-2.5-flash-lite');
    assert.equal(getModel('doubt'), doubt);
    process.env.OPENROUTER_MODEL_TEST = 'openrouter/free';
    assert.equal(getModel('test'), 'openrouter/free');
  } finally { keys.forEach((k,i) => saved[i] === undefined ? delete process.env[k] : process.env[k] = saved[i]); }
});

test('validates complete test and rejects duplicate, incomplete or bad options', () => {
  assert.equal(validateQuestions({questions}, 5).length, 5);
  assert.throws(() => validateQuestions({questions: questions.slice(0, 4)}, 5));
  assert.throws(() => validateQuestions({questions: [...questions.slice(0,4), questions[0]]}, 5));
  assert.throws(() => validateQuestions({questions: [{...questions[0], correctIndex: 4}, ...questions.slice(1)]}, 5));
  assert.throws(() => parseTestInput({subject: 'CS', topic: 'arrays', questionCount: 100}));
});
test('simultaneous identical generations share one provider request; later test remains fresh', async () => {
  let calls = 0;
  const mock = async (_key, opts) => {
    calls++;
    assert.equal(opts.maxTokens, 2200);
    assert.equal(opts.fastJson, true);
    assert.ok([12000, 20000].includes(opts.attemptTimeoutMs));
    await new Promise(resolve => setTimeout(resolve, 15));
    return response;
  };
  const a = Promise.all(Array.from({length: 10}, () => generateTest('mock', input, mock)));
  const results = await a;
  assert.equal(calls, 1);
  assert.equal(results.filter(r => r.coalesced).length, 9);
  await generateTest('mock', input, mock);
  assert.equal(calls, 2);
});
test('failed generation clears in-flight state', async () => {
  await assert.rejects(generateTest('mock', input, async () => { throw new Error('down'); }));
  assert.equal((await generateTest('mock', input, async () => response)).questions.length, 5);
});
test('provider timeout triggers one bounded fallback; invalid credentials do not retry', async () => {
  const original = global.fetch;
  const originalModel = process.env.OPENROUTER_MODEL_TEST;
  process.env.OPENROUTER_MODEL_TEST = 'mock/fast-model';
  let calls = 0;
  try {
    global.fetch = async (_url, opts) => {
      calls++;
      const body = JSON.parse(opts.body);
      assert.equal(body.provider.sort, 'throughput');
      if (calls === 1) await new Promise((_, reject) => {
        const keepAlive = setTimeout(() => reject(new Error('timeout signal failed')), 200);
        opts.signal.addEventListener('abort', () => {clearTimeout(keepAlive); reject(opts.signal.reason);}, {once:true});
      });
      return new Response(JSON.stringify({choices:[{message:{content:'{"questions":[]}',reasoning:'discard'}}]}), {status:200});
    };
    const result = await chatCompletion('mock', {task:'test',messages:[],fastJson:true,attemptTimeoutMs:10,fallbackTimeoutMs:10});
    assert.equal(calls, 2);
    assert.equal(result.text, '{"questions":[]}');
    global.fetch = async () => {calls++; return new Response('denied',{status:401});};
    await assert.rejects(chatCompletion('mock',{task:'test',messages:[],fastJson:true}));
    assert.equal(calls, 3);
  } finally {
    global.fetch = original;
    if (originalModel === undefined) delete process.env.OPENROUTER_MODEL_TEST;
    else process.env.OPENROUTER_MODEL_TEST = originalModel;
  }
});
