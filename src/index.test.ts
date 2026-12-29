import { env, SELF } from 'cloudflare:test';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { extractJsonLd, extractMealime, extractRecipePage, normalizeRecipeUrl } from './index';
import { MODEL, CLASSIFY_BATCH, MAX_OPTIMIZE_STEPS } from './config';

const BASE = 'http://example.com';

// ── CORS ─────────────────────────────────────────────────────────────────────

describe('OPTIONS preflight', () => {
  it('returns 200 with CORS headers on any path', async () => {
    const res = await SELF.fetch(`${BASE}/plan/abc`, { method: 'OPTIONS' });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('GET');
  });
});

describe('JSON responses include CORS header', () => {
  it('GET /plan includes Access-Control-Allow-Origin', async () => {
    const res = await SELF.fetch(`${BASE}/plan/cors-check`);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

// ── /app-version ─────────────────────────────────────────────────────────────

describe('GET /app-version', () => {
  it('returns the deployment version, never cached', async () => {
    const res = await SELF.fetch(`${BASE}/app-version`);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toHaveProperty('version');
  });
});

// ── /plan ────────────────────────────────────────────────────────────────────

describe('GET /plan/:code', () => {
  it('returns null when not found', async () => {
    const res = await SELF.fetch(`${BASE}/plan/missing`);
    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });

  it('returns stored plan', async () => {
    const plan = { days: ['Monday'], meals: { Monday: 'Pasta' } };
    await env.NOURISH_KV.put('plan:abc', JSON.stringify(plan));
    const res = await SELF.fetch(`${BASE}/plan/abc`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(plan);
  });
});

describe('PUT /plan/:code', () => {
  it('stores a plan and returns ok', async () => {
    const plan = { days: ['Tuesday'], meals: { Tuesday: 'Soup' } };
    const res = await SELF.fetch(`${BASE}/plan/xyz`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(plan),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(JSON.parse((await env.NOURISH_KV.get('plan:xyz'))!)).toEqual(plan);
  });
});

// ── /checks ──────────────────────────────────────────────────────────────────

describe('GET /checks/:code', () => {
  it('returns empty array when not found', async () => {
    const res = await SELF.fetch(`${BASE}/checks/missing`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns stored checks', async () => {
    const checks = ['item1', 'item2'];
    await env.NOURISH_KV.put('checks:c1', JSON.stringify(checks));
    const res = await SELF.fetch(`${BASE}/checks/c1`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(checks);
  });
});

describe('PUT /checks/:code', () => {
  it('stores checks and returns ok', async () => {
    const checks = ['item3'];
    const res = await SELF.fetch(`${BASE}/checks/c2`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checks),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(JSON.parse((await env.NOURISH_KV.get('checks:c2'))!)).toEqual(checks);
  });
});

// ── /settings ────────────────────────────────────────────────────────────────

describe('GET /settings/:code', () => {
  it('returns null when not found', async () => {
    const res = await SELF.fetch(`${BASE}/settings/missing`);
    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });

  it('returns stored settings', async () => {
    const settings = { theme: 'dark', servings: 4 };
    await env.NOURISH_KV.put('settings:s1', JSON.stringify(settings));
    const res = await SELF.fetch(`${BASE}/settings/s1`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(settings);
  });
});

describe('PUT /settings/:code', () => {
  it('stores settings and returns ok', async () => {
    const settings = { theme: 'light', servings: 2 };
    const res = await SELF.fetch(`${BASE}/settings/s2`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(JSON.parse((await env.NOURISH_KV.get('settings:s2'))!)).toEqual(settings);
  });
});

// ── /recipes ─────────────────────────────────────────────────────────────────

describe('GET /recipes/:code', () => {
  it('returns empty array when not found', async () => {
    const res = await SELF.fetch(`${BASE}/recipes/missing`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns stored recipes', async () => {
    const recipes = [{ id: 'r-1', name: 'Pasta', tags: ['quick'] }];
    await env.NOURISH_KV.put('recipes:r1', JSON.stringify(recipes));
    const res = await SELF.fetch(`${BASE}/recipes/r1`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(recipes);
  });
});

describe('PUT /recipes/:code', () => {
  it('stores recipes and returns ok', async () => {
    const recipes = [{ id: 'r-2', name: 'Salad', tags: ['vegan'] }];
    const res = await SELF.fetch(`${BASE}/recipes/r2`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(recipes),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(JSON.parse((await env.NOURISH_KV.get('recipes:r2'))!)).toEqual(recipes);
  });
});

// ── /history ─────────────────────────────────────────────────────────────────

describe('GET /history/:code', () => {
  it('returns empty array when not found', async () => {
    const res = await SELF.fetch(`${BASE}/history/missing`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns stored history', async () => {
    const history = [{ savedAt: 1234567890000, plan: { days: [] } }];
    await env.NOURISH_KV.put('history:h1', JSON.stringify(history));
    const res = await SELF.fetch(`${BASE}/history/h1`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(history);
  });
});

describe('PUT /history/:code', () => {
  it('stores history and returns ok', async () => {
    const history = [{ savedAt: 9999999999000, plan: { days: [] } }];
    const res = await SELF.fetch(`${BASE}/history/h2`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(history),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(JSON.parse((await env.NOURISH_KV.get('history:h2'))!)).toEqual(history);
  });
});

// ── /parse-recipe ─────────────────────────────────────────────────────────────

describe('POST /parse-recipe', () => {
  it('returns 400 when no url or text provided', async () => {
    const res = await SELF.fetch(`${BASE}/parse-recipe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    expect((await res.json() as any).error).toBeTruthy();
  });
});

describe('Anthropic calls', () => {
  afterEach(() => vi.restoreAllMocks());

  function mockAnthropic(response: object) {
    const calls: { headers: Headers; body: any }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
      calls.push({ headers: new Headers(init?.headers), body: JSON.parse(init?.body) });
      return new Response(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } });
    });
    return calls;
  }
  const parseText = () => SELF.fetch(`${BASE}/parse-recipe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Toast: toast bread.' }),
  });

  it('uses the current model with fallbacks and room for thinking, and skips thinking blocks', async () => {
    const calls = mockAnthropic({
      stop_reason: 'end_turn',
      content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"recipes":[{"name":"Toast"}]}' }],
    });
    const res = await parseText();
    expect(await res.json()).toEqual({ name: 'Toast', sourceUrl: '' });
    expect(calls[0].body.model).toBe(MODEL);
    expect(calls[0].body.output_config.format.type).toBe('json_schema');
    expect(calls[0].body.fallbacks).toBe('default');
    expect(calls[0].body.max_tokens).toBeGreaterThanOrEqual(16000);
    expect(calls[0].headers.get('anthropic-beta')).toBe('server-side-fallback-2026-07-01');
  });

  const generate = () => SELF.fetch(`${BASE}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'claude-sonnet-4-20250514', max_tokens: 100, messages: [] }),
  });

  it('/generate overrides a stale model from the client', async () => {
    const calls = mockAnthropic({ stop_reason: 'end_turn', content: [] });
    await (await generate()).text();
    expect(calls[0].body.model).toBe(MODEL);
  });

  it('/generate streams back Claude\'s reply as JSON', async () => {
    const reply = { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"days":[]}' }] };
    mockAnthropic(reply);
    const res = await generate();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(await res.text())).toEqual(reply);
  });

  it('/generate streams from Claude and assembles the reply', async () => {
    const sse = [
      { type: 'message_start', message: { id: 'msg_1', model: MODEL, usage: { input_tokens: 10 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'hmm' } },
      { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: '{"days":' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: '[]}' } },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7 } },
      { type: 'message_stop' },
    ].map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
    let sent: any;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input: any, init?: any) => {
      sent = JSON.parse(init?.body);
      // Arrives in small pieces that split events and lines, like a real stream
      const enc = new TextEncoder();
      const body = new ReadableStream({ start(c) { for (let i = 0; i < sse.length; i += 7) c.enqueue(enc.encode(sse.slice(i, i + 7))); c.close(); } });
      return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
    });
    const body = JSON.parse(await (await generate()).text());
    expect(sent.stream).toBe(true);
    expect(body.stop_reason).toBe('end_turn');
    expect(body.content.map((b: any) => b.text || '').join('')).toBe('{"days":[]}');
    expect(body.usage.output_tokens).toBe(7);
  });

  it('/generate reports an error event mid-stream', async () => {
    const sse = `event: error\ndata: ${JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })}\n\n`;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(sse, { headers: { 'Content-Type': 'text/event-stream' } }));
    const body = JSON.parse(await (await generate()).text());
    expect(body.error.message).toBe('Overloaded');
  });

  it('/generate turns a non-JSON reply into a JSON error', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('<html>Bad gateway</html>', { status: 502 }));
    const body = JSON.parse(await (await generate()).text());
    expect(body.error.message).toContain('HTTP 502');
  });

  it('/generate turns a network failure into a JSON error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('connection reset'));
    const body = JSON.parse(await (await generate()).text());
    expect(body.error.message).toContain('connection reset');
  });

  it('reports "No recipe found" when the page has no recipe', async () => {
    mockAnthropic({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"recipes":[]}' }] });
    const res = await parseText();
    expect(res.status).toBe(400);
    expect((await res.json() as any).error).toContain('No recipe found');
  });

  it('PDF import returns the recipes array', async () => {
    const calls = mockAnthropic({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: '{"recipes":[{"name":"A"},{"name":"B"}]}' }],
    });
    const fd = new FormData();
    fd.append('pdf', new File(['%PDF-1.4'], 'r.pdf', { type: 'application/pdf' }));
    const res = await SELF.fetch(`${BASE}/parse-pdf`, { method: 'POST', body: fd });
    expect(await res.json()).toEqual({ recipes: [{ name: 'A' }, { name: 'B' }] });
    expect(calls[0].body.messages[0].content[0].type).toBe('document');
  });

  it('asks for diets restricted to the four app approaches', async () => {
    const calls = mockAnthropic({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"recipes":[{"name":"Toast"}]}' }] });
    await parseText();
    const recipe = calls[0].body.output_config.format.schema.properties.recipes.items;
    expect(recipe.required).toContain('diets');
    expect(recipe.properties.diets.items.enum).toEqual(['climatarian', 'mediterranean', 'omnivore', 'plant-based']);
  });

  it('asks which meals the recipe suits and how much cooking it needs when eaten', async () => {
    const calls = mockAnthropic({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"recipes":[{"name":"Toast"}]}' }] });
    await parseText();
    const recipe = calls[0].body.output_config.format.schema.properties.recipes.items;
    expect(recipe.required).toEqual(expect.arrayContaining(['mealTypes', 'cooking']));
    expect(recipe.properties.mealTypes.items.enum).toEqual(['breakfast', 'lunch', 'dinner', 'snack', 'side']);
    expect(recipe.properties.cooking.enum).toEqual(['none', 'make-ahead', 'at-meal']);
    expect(calls[0].body.messages[0].content).toContain('cooking: how much cooking');
  });

  const classify = (recipes: unknown, path = '/classify-recipes') => SELF.fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipes }),
  });

  it('/classify-recipes returns diets, meal types and cooking per id and drops ids it was not asked about', async () => {
    const r1 = { id: 'r-1', diets: ['omnivore', 'climatarian'], mealTypes: ['dinner'], cooking: 'at-meal' };
    const calls = mockAnthropic({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({ results: [
        r1,
        { id: 'r-bogus', diets: ['omnivore'], mealTypes: ['lunch'], cooking: 'none' },
      ] }) }],
    });
    const res = await classify([{ id: 'r-1', name: 'Salmon', ingredients: ['6 oz salmon'], steps: ['Sear the salmon.'] }]);
    expect(await res.json()).toEqual({ results: [r1] });
    expect(calls[0].body.messages[0].content).toContain('id=r-1 | Salmon | 6 oz salmon | steps: Sear the salmon.');
    const item = calls[0].body.output_config.format.schema.properties.results.items;
    expect(item.required).toEqual(['id', 'diets', 'mealTypes', 'cooking']);
    expect(item.properties.mealTypes.items.enum).toEqual(['breakfast', 'lunch', 'dinner', 'snack', 'side']);
    expect(item.properties.cooking.enum).toEqual(['none', 'make-ahead', 'at-meal']);
  });

  it('/classify-diets still answers (old name)', async () => {
    mockAnthropic({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"results":[]}' }] });
    const res = await classify([{ id: 'r-1', name: 'Toast', ingredients: [] }], '/classify-diets');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ results: [] });
  });

  it('/classify-recipes rejects empty and oversized batches without calling Claude', async () => {
    const calls = mockAnthropic({ stop_reason: 'end_turn', content: [] });
    expect((await classify([])).status).toBe(400);
    const many = Array.from({ length: CLASSIFY_BATCH + 1 }, (_, i) => ({ id: 'r-' + i, name: 'x', ingredients: [] }));
    expect((await classify(many)).status).toBe(400);
    expect(calls.length).toBe(0);
  });

  const optimize = (body: unknown) => SELF.fetch(`${BASE}/optimize-steps`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  it('/optimize-steps sends the recipe with a step schema and cleans up ids and deps', async () => {
    const calls = mockAnthropic({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify({
        steps: [
          { id: 's1', kind: 'prep', text: 'Mince all the garlic; set aside half.', mins: 3, handsOn: true, after: [], uses: [{ ing: 1, part: 1 }] },
          { id: 's1', kind: 'cook', text: 'Bake.', mins: 999, handsOn: false, after: ['s1', 's9', 's1'],
            uses: [{ ing: 1, part: 0.25 }, { ing: 2, part: 0 }, { ing: 1, part: 0.25 }, { ing: 3, part: 1 }, { ing: 0, part: 1 }] },
          { id: 's3', kind: 'cook', text: 'Toss.', mins: 5, handsOn: true, after: [],
            uses: [{ ing: 1, part: 1, prepped: true }, { ing: 2, part: 0.4, prepped: false }, { ing: 1, part: 0.5, prepped: false }] },
          { id: 's4', kind: 'cook', text: 'Serve.', mins: 1, handsOn: true, after: [], uses: [{ ing: 1, part: 1, prepped: true }] },
        ],
        changes: ['Minced garlic once'],
      }) }],
    });
    const res = await optimize({ name: 'Salmon', ingredients: ['2 cloves garlic', '1 tbsp olive oil'], steps: ['Mince garlic.', 'Mince more garlic.'] });
    const out = await res.json() as any;
    expect(out.changes).toEqual(['Minced garlic once']);
    expect(out.steps[1].id).not.toBe('s1');           // duplicate id renamed
    expect(out.steps[1].mins).toBe(600);              // clamped
    expect(out.steps[1].after).toEqual(['s1']);       // unknown id dropped, deduped
    expect(out.steps[0].uses).toEqual([{ i: 0, part: 1 }]);  // 1-based ingredient numbers → indexes
    // repeats merged, a zero part means all of it, out-of-range numbers dropped
    expect(out.steps[1].uses).toEqual([{ i: 0, part: 0.5 }, { i: 1, part: 1 }]);
    // a fresh share wins over a prepped reference to the same ingredient; prepped is kept when alone
    expect(out.steps[2].uses).toEqual([{ i: 0, part: 0.5 }, { i: 1, part: 0.4 }]);
    expect(out.steps[3].uses).toEqual([{ i: 0, part: 1, prepped: true }]);
    const req = calls[0].body;
    expect(req.output_config.effort).toBe('medium');
    expect(req.output_config.format.schema.properties.steps.items.required).toContain('handsOn');
    expect(req.output_config.format.schema.properties.steps.items.required).toContain('label');
    expect(req.messages[0].content).toContain('2. Mince more garlic.');
    expect(req.messages[0].content).toContain('2. 1 tbsp olive oil');  // numbered for uses
    expect(req.output_config.format.schema.properties.steps.items.required).toContain('uses');
    expect(req.output_config.format.schema.properties.steps.items.properties.uses.items.required).toContain('prepped');
    expect(req.messages[0].content).toContain('fresh parts for one ingredient add up to 1');
  });

  it('/optimize-steps rejects missing or oversized step lists without calling Claude', async () => {
    const calls = mockAnthropic({ stop_reason: 'end_turn', content: [] });
    expect((await optimize({ name: 'x', steps: [] })).status).toBe(400);
    expect((await optimize({ name: 'x', steps: Array(MAX_OPTIMIZE_STEPS + 1).fill('Stir.') })).status).toBe(400);
    expect(calls.length).toBe(0);
  });

  it('/optimize-steps passes the household\'s cooking notes to Claude', async () => {
    const calls = mockAnthropic({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"steps":[],"changes":[]}' }] });
    await optimize({ name: 'Salmon', ingredients: [], steps: ['Bake 15 minutes.'], notes: ['"Bake salmon" took 20 min, not 15'] });
    expect(calls[0].body.messages[0].content).toContain('NOTES FROM COOKING THIS BEFORE');
    expect(calls[0].body.messages[0].content).toContain('took 20 min, not 15');
  });

  const revise = (body: unknown) => SELF.fetch(`${BASE}/revise-recipe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  it('/revise-recipe sends the recipe and feedback and returns the revision', async () => {
    const revised = { recipe: { name: 'Salmon', prepMins: 40, calories: 500, protein: 40, carbs: 10, fat: 30,
      ingredients: ['6 oz salmon'], steps: ['Bake 20 minutes.'], notes: '' }, changes: ['Bake 20 minutes instead of 15'] };
    const calls = mockAnthropic({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(revised) }] });
    const res = await revise({ recipe: { name: 'Salmon', ingredients: ['6 oz salmon'], steps: ['Bake 15 minutes.'] },
      feedback: 'It needed 20 minutes', notes: ['"Bake salmon" took 20 min, not 15'] });
    expect(await res.json()).toEqual(revised);
    const prompt = calls[0].body.messages[0].content;
    expect(prompt).toContain('FEEDBACK: It needed 20 minutes');
    expect(prompt).toContain('1. Bake 15 minutes.');
    expect(prompt).toContain('took 20 min, not 15');
    expect(calls[0].body.output_config.format.schema.required).toEqual(['recipe', 'changes']);
  });

  it('/revise-recipe rejects requests without steps or feedback, without calling Claude', async () => {
    const calls = mockAnthropic({ stop_reason: 'end_turn', content: [] });
    expect((await revise({ recipe: { steps: [] }, feedback: 'x' })).status).toBe(400);
    expect((await revise({ recipe: { steps: ['Stir.'] }, feedback: '  ' })).status).toBe(400);
    expect(calls.length).toBe(0);
  });

  it('reports a refusal instead of parsing it', async () => {
    mockAnthropic({ stop_reason: 'refusal', content: [] });
    const res = await parseText();
    expect(res.status).toBe(400);
    expect((await res.json() as any).error).toContain('declined');
  });
});

describe('Mealime import', () => {
  afterEach(() => vi.restoreAllMocks());

  it('normalizes recipe_variants links to the public print page', () => {
    expect(normalizeRecipeUrl('https://app.mealime.com/recipe_variants/10694'))
      .toBe('https://app.mealime.com/recipe_variants/10694/print');
    expect(normalizeRecipeUrl('https://app.mealime.com/recipe_variants/10694/print'))
      .toBe('https://app.mealime.com/recipe_variants/10694/print');
    expect(normalizeRecipeUrl('https://example.com/pasta')).toBe('https://example.com/pasta');
  });

  it('extracts title, shopping list and per-step amounts from a print page', () => {
    const html = `<div class="meal-header"><h1>Mini Glazed Meatloaves &amp; Carrots</h1></div>
      <p class="description">40 minutes | 4 servings</p>
      <ul><li class="cookware"><a href="#">muffin pan</a></li></ul>
      <ul><li class="line-item"><div class="quantity">2</div><div class="ingredient">eggs</div></li>
      <li class="line-item"><div class="quantity">&nbsp</div><div class="ingredient">salt</div></li></ul>
      <ul><li class="instruction"><div class="number">1</div><div class="content"><div class="primary">Mix it.</div>
      <div class="secondary"><pre>2 eggs
1 tsp salt</pre></div></div></li>
      <li class="instruction"><div class="number">2</div><div class="content"><div class="primary">Season carrots.</div>
      <div class="secondary"><pre>⅛ tsp salt</pre></div></div></li></ul>`;
    const text = extractMealime(html)!;
    expect(text).toContain('Recipe: Mini Glazed Meatloaves & Carrots');
    expect(text).toContain('40 minutes | 4 servings');
    expect(text).toContain('- 2 eggs\n- salt');
    expect(text).toContain('1. Mix it.\n   Uses: 2 eggs; 1 tsp salt');
    expect(text).toContain('2. Season carrots.\n   Uses: ⅛ tsp salt');
    expect(text).not.toContain('muffin pan');
  });

  const nextPage = (recipe: object) => `<html><body><h1>Lemon Salmon</h1><script id="__NEXT_DATA__" type="application/json">${
    JSON.stringify({ props: { pageProps: { publishedRecipe: recipe } } })}</script></body></html>`;
  const salmon = {
    id: 42, name: 'Lemon Salmon & Greens', cooking_minutes: 30, serving_count: 4,
    cookwares: [{ name: 'baking sheet pan' }],
    line_items: [{ quantity: '1 ½ lb', ingredient_name: 'salmon fillet' }, { quantity: '', ingredient_name: 'salt' }],
    instructions: [
      { primary_message: 'Heat the oven.', secondary_message: '' },
      { primary_message: 'Season the salmon.', secondary_message: '1 ½ lb salmon fillet\r\n½ tsp salt\r\n' },
    ],
    nutrition: { energy: 470.9, protein: 40.08, carbs: 7.56, fat: 31.09 },
  };

  it('extracts the recipe from a www.mealime.com page\'s embedded JSON', () => {
    const text = extractMealime(nextPage(salmon))!;
    expect(text).toContain('Recipe: Lemon Salmon & Greens');
    expect(text).toContain('30 minutes | 4 servings');
    expect(text).toContain('470.9 calories, 40.08 g protein, 7.56 g carbs, 31.09 g fat');
    expect(text).toContain('- 1 ½ lb salmon fillet\n- salt');
    expect(text).toContain('1. Heat the oven.\n2. Season the salmon.\n   Uses: 1 ½ lb salmon fillet; ½ tsp salt');
    expect(text).not.toContain('baking sheet');
  });

  it('sends a www.mealime.com link\'s step amounts to Claude', async () => {
    const link = 'https://www.mealime.com/recipes/lemon-salmon/42';
    const urls: string[] = [];
    let prompt = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: any) => {
      urls.push(String(input?.url ?? input));
      if (urls.length === 1) return new Response(nextPage(salmon), { headers: { 'Content-Type': 'text/html' } });
      prompt = JSON.stringify(JSON.parse(init.body).messages);
      return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"recipes":[{"name":"Lemon Salmon"}]}' }] }),
        { headers: { 'Content-Type': 'application/json' } });
    });
    const res = await SELF.fetch(`${BASE}/parse-recipe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: link }),
    });
    expect(await res.json()).toEqual({ name: 'Lemon Salmon', sourceUrl: link });
    expect(urls[0]).toBe(link);
    expect(prompt).toContain('Uses: 1 ½ lb salmon fillet; ½ tsp salt');
  });

  it('returns null for pages that are not Mealime recipes', () => {
    expect(extractMealime('<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{}}}</script>')).toBeNull();
    expect(extractMealime('<html><body>Page not found</body></html>')).toBeNull();
  });
});

describe('embedded recipe data', () => {
  const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  const soup = {
    '@type': 'Recipe', name: 'Bean &amp; Kale Soup', recipeYield: ['4', '4 servings'], totalTime: 'PT30M',
    nutrition: { calories: '300 calories', proteinContent: '15 g' },
    recipeIngredient: ['2 cups beans', '1 bunch kale'],
    recipeInstructions: [{ '@type': 'HowToStep', text: '<p>Simmer beans.</p>' }, { '@type': 'HowToStep', text: 'Add kale.' }],
  };

  it('reads a store page on Mealime\'s platform, with step-only ingredients', () => {
    const recipe = {
      name: 'Sausage Soup', cookingMinutes: 30, yield: { servings: 4 },
      nutrition: { energy: 697, protein: 36.92, carbs: 62.85, fat: 35.57 },
      bundle: { items: [{ name: 'ground pork sausage', formattedQuantity: '1 lb' }] },
      instructions: [{ message: 'Preheat a pot.' },
        { message: 'Add sausage and water.', lineItems: [{ formatted: '1 lb ground pork sausage' }, { formatted: '2 cup water' }] }],
    };
    const html = ld(soup) + `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { recipe } } })}</script>`;
    const text = extractRecipePage('https://www.albertsons.com/meal-plans-recipes/shop/sausage-soup', html)!;
    expect(text).toContain('Recipe: Sausage Soup');
    expect(text).toContain('30 minutes | 4 servings');
    expect(text).toContain('697 calories, 36.92 g protein');
    expect(text).toContain('- 1 lb ground pork sausage');
    expect(text).toContain('Uses: 1 lb ground pork sausage; 2 cup water');
  });

  it('reads schema.org recipes, including inside @graph', () => {
    const html = ld({ '@type': 'Organization' }) + ld({ '@graph': [{ '@type': 'WebPage' }, { ...soup, '@type': ['Recipe', 'NewsArticle'] }] });
    const text = extractRecipePage('https://example.com/soup', html)!;
    expect(text).toContain('Recipe: Bean & Kale Soup');
    expect(text).toContain('Yield: 4, 4 servings');
    expect(text).toContain('calories 300 calories, protein 15 g');
    expect(text).toContain('- 2 cups beans\n- 1 bunch kale');
    expect(text).toContain('Simmer beans.\nAdd kale.');
  });

  it('reads sectioned and plain-text instructions', () => {
    const sections = [{ '@type': 'HowToSection', name: 'Soup', itemListElement: [{ text: 'Boil.' }] }, 'Serve.'];
    expect(extractJsonLd(ld({ ...soup, recipeInstructions: sections }))).toContain('Soup:\nBoil.\nServe.');
    expect(extractJsonLd(ld({ ...soup, recipeInstructions: 'Boil, then serve.' }))).toContain('Boil, then serve.');
  });

  it('returns null without a complete recipe, so the page text is used', () => {
    expect(extractJsonLd('<script type="application/ld+json">{broken</script>')).toBeNull();
    expect(extractJsonLd(ld({ ...soup, recipeInstructions: [] }))).toBeNull();
    expect(extractRecipePage('https://example.com', '<html><body>Toast</body></html>')).toBeNull();
  });
});

// ── /globalrecipes ────────────────────────────────────────────────────────────

describe('GET /globalrecipes', () => {
  it('returns empty array when no global recipes exist', async () => {
    const res = await SELF.fetch(`${BASE}/globalrecipes`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns stored global recipes', async () => {
    const recipes = [{ id: 'r-1', name: 'Shared Pasta', sharedBy: { code: 'ABC123', name: 'Test Family' } }];
    await env.NOURISH_KV.put('recipes:global', JSON.stringify(recipes));
    const res = await SELF.fetch(`${BASE}/globalrecipes`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(recipes);
  });
});

describe('PUT /globalrecipes', () => {
  it('stores global recipes and returns ok', async () => {
    const recipes = [{ id: 'r-2', name: 'Community Curry', sharedBy: { code: 'XYZ789', name: 'Curry House' } }];
    const res = await SELF.fetch(`${BASE}/globalrecipes`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(recipes),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(JSON.parse((await env.NOURISH_KV.get('recipes:global'))!)).toEqual(recipes);
  });
});

// ── /parse-pdf ────────────────────────────────────────────────────────────────

describe('POST /parse-pdf', () => {
  it('returns 400 when no pdf field is provided', async () => {
    const fd = new FormData();
    const res = await SELF.fetch(`${BASE}/parse-pdf`, { method: 'POST', body: fd });
    expect(res.status).toBe(400);
    expect((await res.json() as any).error).toBeTruthy();
  });

  it('returns 400 when pdf exceeds 10 MB', async () => {
    const big = new Uint8Array(11 * 1024 * 1024).fill(37); // 11 MB of '%' chars
    const fd = new FormData();
    fd.append('pdf', new File([big], 'big.pdf', { type: 'application/pdf' }));
    const res = await SELF.fetch(`${BASE}/parse-pdf`, { method: 'POST', body: fd });
    expect(res.status).toBe(400);
    expect((await res.json() as any).error).toMatch(/too large/i);
  });
});

// ── unknown routes ────────────────────────────────────────────────────────────

describe('unknown routes', () => {
  it('returns 404', async () => {
    const res = await SELF.fetch(`${BASE}/unknown`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
  });

  it('returns 404 for route with missing code segment', async () => {
    const res = await SELF.fetch(`${BASE}/plan`);
    expect(res.status).toBe(404);
  });
});
