/*
 * Drives the real Flow page in Chromium against a scripted `window.adcode`.
 *
 * Bundled from source with esbuild and styled with the real stylesheets, then used the way a
 * person would: every agent is a card with a status, Give a task starts a solo run and the card
 * says Starting at once, then Working with its plan's progress; Stop asks first; Pause and
 * Resume change the saved flow; a card that cannot start says why; every panel folds and opens
 * with the mouse and the keyboard, and is remembered per project.
 *
 * FLOW_SHOTS=<folder> also saves screenshots of the states it reaches.
 */
const { app, BrowserWindow } = require('electron');
const { readFileSync, mkdtempSync, writeFileSync, mkdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve } = require('node:path');
const esbuild = require('esbuild');

const shots = process.env.FLOW_SHOTS || '';
app.setPath('userData', mkdtempSync(resolve(tmpdir(), 'adcode-flow-ui-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1360, height: 820, webPreferences: { backgroundThrottling: false } });
  // A hidden window stops painting DOM changes between captures; for screenshots it is shown
  // off-screen, without focus, so every capture is the page as it is.
  if (shots) { win.setPosition(-4000, 0); win.showInactive(); }
  const shot = async (name) => {
    if (!shots) return;
    mkdirSync(shots, { recursive: true });
    console.log('SHOT ' + name + ' coder=' + await win.webContents.executeJavaScript("document.querySelector('.flow-node[data-id=coder]')?.dataset.phase"));
    // A hidden window paints lazily: ask for a fresh frame and give it time to land.
    win.webContents.invalidate();
    await new Promise((done) => setTimeout(done, 450));
    await win.webContents.capturePage();
    await new Promise((done) => setTimeout(done, 250));
    writeFileSync(resolve(shots, name + '.png'), (await win.webContents.capturePage()).toPNG());
  };
  try {
    // A file page, not about:blank: the panels are remembered in localStorage, which about:blank lacks.
    const blank = resolve(mkdtempSync(resolve(tmpdir(), 'adcode-flow-page-')), 'index.html');
    writeFileSync(blank, '<!doctype html><meta charset="utf-8"><title>Flow</title>');
    await win.loadFile(blank);
    const root = resolve(__dirname, '../../../..');
    const renderer = resolve(__dirname, '../../src/renderer');
    const css = ['tokens.css', 'design-system.css', 'selectMenu.css', 'flow.css'].map((file) => readFileSync(resolve(renderer, 'styles', file), 'utf8')).join('\n');
    const bundle = esbuild.buildSync({
      entryPoints: [resolve(renderer, 'agents/flowCanvas.ts')],
      bundle: true, write: false, format: 'iife', globalName: 'FlowModule', platform: 'browser', target: 'es2022', logLevel: 'silent',
      alias: {
        '@adcode/ai/agentFlow': resolve(root, 'packages/ai/src/agentFlow.ts'),
        '@adcode/ai/toolAccess': resolve(root, 'packages/ai/src/toolAccess.ts'),
      },
    }).outputFiles[0].text;
    const step = async (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
    await step(`
      document.documentElement.dataset.theme = 'dark';
      const style = document.createElement('style'); style.textContent = ${JSON.stringify(css)}; document.head.append(style);
      document.body.style.cssText = 'margin:0;background:var(--bg-app);font-family:system-ui;height:100vh';
      const calls = window.__calls = [];
      const settings = window.__settings = {};
      const teams = new Map();
      const teamListeners = [], liveListeners = [], settingsListeners = [], eventListeners = [];
      let sequence = 0;
      window.__status = { providers: [{ id: 'tagflow', displayName: 'ADCode Free AI', models: [{ id: 'fable-5-2', name: 'Fable 5.2' }], hasKey: true, needsKey: false, transport: 'native' }], activeProvider: 'tagflow', activeModel: 'fable-5-2', ready: true };
      window.__root = '/project-a';
      let releaseStart; window.__startGate = new Promise((done) => { releaseStart = done; }); window.__releaseStart = () => releaseStart();
      const view = (id, input, state) => ({ id, kind: 'solo', group: null, hold: null, touchedPaths: [], state, prompt: input.prompt, acceptanceCriteria: [], concurrency: 1,
        roles: input.roles, nodes: input.nodes.map((node) => ({ ...node, state: 'pending', failure: null })), handoffs: [], routes: {},
        budget: { usedTokens: 0, tokenLimit: 1, reservedTokens: 0, usedCostMicros: 0, costMicrosLimit: 1e12, reservedCostMicros: 0 },
        merge: { state: 'idle', combinedTaskId: null, conflicts: [] }, baseKind: null, activity: {}, confirmedAt: null, createdAt: Date.now(), updatedAt: Date.now() });
      window.__emitTeam = (team) => { teams.set(team.id, team); for (const listener of teamListeners) listener(structuredClone(team)); };
      window.__emitLive = (event) => { for (const listener of liveListeners) listener(structuredClone(event)); };
      window.__teams = teams;
      window.adcode = {
        settings: {
          read: async () => ({ ...settings }),
          write: async (id, value) => { settings[id] = value; calls.push(['write', id]); return { ...settings }; },
          onChanged: (listener) => { settingsListeners.push(listener); return () => {}; },
        },
        ai: {
          status: async () => structuredClone(window.__status),
          onEvent: (listener) => { eventListeners.push(listener); return () => {}; },
          onQuestion: () => () => {}, onQuestionDone: () => () => {},
        },
        aiTeam: {
          list: async () => [...teams.values()].map((team) => structuredClone(team)),
          configure: async (input) => { calls.push(['configure', input]); const team = view('run-' + (++sequence), input, 'configured'); teams.set(team.id, team); return structuredClone(team); },
          start: async (id) => { calls.push(['start', id]); await window.__startGate; const team = teams.get(id); const next = { ...team, state: 'running', confirmedAt: Date.now(), updatedAt: Date.now(), nodes: team.nodes.map((node) => ({ ...node, state: 'running' })), activity: { task: { text: 'Reading src/auth/login.ts', at: Date.now() } } }; teams.set(id, next); return structuredClone(next); },
          cancel: async (id) => { calls.push(['cancel', id]); const next = { ...teams.get(id), state: 'cancelled', updatedAt: Date.now() }; teams.set(id, next); return structuredClone(next); },
          onChanged: (listener) => { teamListeners.push(listener); return () => {}; },
          onRemoved: () => () => {},
        },
        aiLive: { onEvent: (listener) => { liveListeners.push(listener); return () => {}; } },
        aiUsage: { allowance: async () => null },
        workspace: { current: async () => ({ root: window.__root }), onChanged: (listener) => { window.__workspaceChanged = listener; return () => {}; } },
        clipboard: { writeText: async () => {} },
      };
      ${bundle}
      window.__confirmAnswer = true;
      const page = window.__page = FlowModule.createFlowCanvas({
        prompt: async () => null,
        confirm: async (title) => { calls.push(['confirm', title]); return window.__confirmAnswer; },
        showChat: () => calls.push(['showChat']),
        draftInChat: (text) => calls.push(['draft', text]),
        openConnect: () => calls.push(['connect']),
        openFolder: () => calls.push(['folder']),
        openRuns: () => calls.push(['runs']),
        saveAllOpenFiles: async () => { calls.push(['save']); },
      });
      page.element.style.height = '100vh';
      document.body.append(page.element);
      page.shown();
      window.__settle = async () => { for (let i = 0; i < 12; i++) await new Promise((done) => setTimeout(done, 15)); };
      window.__node = (id) => document.querySelector('.flow-node[data-id="' + id + '"]');
      await window.__settle();
      await new Promise((done) => setTimeout(done, 300));
    `);
    await shot('01-cards-idle');
    const results = {};
    const check = async (name, code) => { try { results[name] = await step(code); } catch (error) { results[name] = String(error); } };

    await check('cardsRead', `
      const cards = [...document.querySelectorAll('.flow-node')];
      return cards.length === 5 && cards.every((card) => card.querySelector('.flow-node-name').textContent && card.querySelector('.flow-node-detail').textContent.includes('·') && card.querySelector('.flow-status-label').textContent === 'Idle' && card.querySelector('.flow-node-step').textContent.length > 0)
        && __node('coder').querySelector('[data-action="assign"]').textContent.includes('Give a task')
        && __node('thinker').querySelector('[data-action="ask-chat"]') !== null;
    `);

    // Give a task: the panel opens with the box focused; Start says Starting before the run answers.
    await check('assignFocusesTask', `
      __node('coder').querySelector('[data-action="assign"]').click(); await __settle();
      const input = document.querySelector('.flow-task-input');
      return !!input && document.activeElement === input && document.querySelector('.flow-inspector .flow-side-title').textContent === 'Coder';
    `);
    await check('startShowsStarting', `
      const input = document.querySelector('.flow-task-input');
      input.value = 'Fix the login bug in src/auth'; input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
      await __settle();
      const card = __node('coder');
      const configure = __calls.find((call) => call[0] === 'configure');
      return card.dataset.phase === 'starting' && card.querySelector('.flow-node-ring') !== null && card.querySelector('.flow-status-label').textContent === 'Starting'
        && !!configure && configure[1].kind === 'solo' && configure[1].roles[0].id === 'flow-coder' && configure[1].prompt === 'Fix the login bug in src/auth'
        && __calls.findIndex((call) => call[0] === 'save') < __calls.findIndex((call) => call[0] === 'configure');
    `);
    await shot('02-starting');
    await check('workingWithProgress', `
      __releaseStart(); await __settle();
      const run = [...__teams.values()][0];
      __emitLive({ source: { teamId: run.id, nodeId: 'task', roleId: 'flow-coder', label: 'Coder', model: 'fable-5-2', kind: 'solo' }, event: { kind: 'plan', steps: [{ step: 'Read the login code', status: 'done' }, { step: 'Fix the redirect', status: 'in_progress' }, { step: 'Run the tests', status: 'pending' }] } });
      await __settle();
      const card = __node('coder');
      return card.dataset.phase === 'working' && card.querySelector('.flow-status-label').textContent === 'Working'
        && card.querySelector('.flow-progress-count')?.textContent === '1/3' && card.querySelector('.flow-node-step').textContent === 'Fix the redirect'
        && card.querySelector('[data-action="stop"]') !== null && card.querySelector('.flow-node-ring') !== null && __node('tester').querySelector('.flow-node-ring') === null
        && document.querySelector('.flow-live-summary').textContent.includes('1 working');
    `);
    await shot('03-working');
    await check('stopAsksThenCancels', `
      __confirmAnswer = false;
      __node('coder').querySelector('[data-action="stop"]').click(); await __settle();
      const kept = !__calls.some((call) => call[0] === 'cancel') && __calls.some((call) => call[0] === 'confirm');
      __confirmAnswer = true;
      __node('coder').querySelector('[data-action="stop"]').click(); await __settle();
      return kept && __calls.some((call) => call[0] === 'cancel') && __node('coder').dataset.phase === 'idle';
    `);
    await check('pauseResume', `
      __node('tester').querySelector('[data-action="pause"]').click(); await __settle();
      await new Promise((done) => setTimeout(done, 450));
      const saved = JSON.parse(__settings['adcode.ai.agentFlows']).find((flow) => flow.agents.some((agent) => agent.id === 'tester'));
      const pausedOk = __node('tester').dataset.phase === 'paused' && saved.agents.find((agent) => agent.id === 'tester').paused === true;
      __node('tester').querySelector('[data-action="resume"]').click(); await __settle();
      await new Promise((done) => setTimeout(done, 450));
      const resumed = JSON.parse(__settings['adcode.ai.agentFlows'])[0].agents.find((agent) => agent.id === 'tester');
      return pausedOk && __node('tester').dataset.phase === 'idle' && resumed.paused === undefined;
    `);
    await check('blockedSaysWhy', `
      __status = { ...__status, ready: false };
      __page.shown(); await __settle(); await new Promise((done) => setTimeout(done, 100));
      const card = __node('reviewer');
      const connect = card.querySelector('[data-action="connect"]');
      const ok = card.classList.contains('is-blocked') && /No model is connected/.test(card.querySelector('.flow-node-step').textContent) && !!connect;
      connect.click(); await __settle();
      return ok && __calls.some((call) => call[0] === 'connect');
    `);
    await shot('04-blocked');
    await check('enterRunsPrimary', `
      __status = { ...__status, ready: true }; __page.shown(); await __settle(); await new Promise((done) => setTimeout(done, 100));
      document.activeElement?.blur();
      const card = __node('researcher'); card.focus(); await __settle();
      __node('researcher').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await __settle();
      return document.activeElement?.classList.contains('flow-task-input') && document.querySelector('.flow-inspector .flow-side-title').textContent === 'Researcher';
    `);
    // Panels: sections fold from their heading, sides from their arrow, all from the toolbar and keys.
    await check('sectionFolds', `
      const toggle = document.querySelector('.flow-section[data-panel="settings"] .flow-section-toggle');
      toggle.click(); await __settle();
      const folded = toggle.getAttribute('aria-expanded') === 'false' && document.querySelector('.flow-section[data-panel="settings"] .flow-section-body').hidden;
      toggle.click(); await __settle();
      return folded && toggle.getAttribute('aria-expanded') === 'true';
    `);
    await check('sideFoldsAndCanvasGrows', `
      const stage = document.querySelector('.flow-stage'); const before = stage.clientWidth;
      document.querySelector('.flow-palette .flow-side-fold').click(); await __settle();
      const after = stage.clientWidth;
      return document.querySelector('.flow-palette').classList.contains('is-collapsed') && after > before + 100 && !document.querySelector('.flow-palette .flow-side-strip').hidden;
    `);
    await shot('05-left-folded');
    await check('keyboardFolds', `
      document.activeElement?.blur(); document.querySelector('.flow-stage').focus();
      document.querySelector('.flow-stage').dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true })); await __settle();
      const right = document.querySelector('.flow-inspector').classList.contains('is-collapsed');
      document.querySelector('.flow-stage').dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true })); await __settle();
      const leftOpen = !document.querySelector('.flow-palette').classList.contains('is-collapsed');
      // Typing a bracket in a text box types it; it does not fold anything.
      const input = document.querySelector('.flow-try .flow-input'); input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true })); await __settle();
      return right && leftOpen && !document.querySelector('.flow-palette').classList.contains('is-collapsed');
    `);
    await check('collapseAll', `
      const button = document.querySelector('.flow-fold-all');
      button.click(); await __settle();
      const all = [...document.querySelectorAll('.flow-side')].every((side) => side.classList.contains('is-collapsed')) && button.textContent.includes('Expand all');
      return all;
    `);
    await shot('06-all-collapsed');
    await check('rememberedPerProject', `
      const keyA = Object.keys(localStorage).find((key) => key.startsWith('adcode.flow.panels:') && key.includes('project-a'));
      const savedA = keyA && JSON.parse(localStorage.getItem(keyA)).length === 6;
      __root = '/project-b'; __workspaceChanged(); await __settle(); await new Promise((done) => setTimeout(done, 100));
      const openInB = [...document.querySelectorAll('.flow-side')].every((side) => !side.classList.contains('is-collapsed'));
      __root = '/project-a'; __workspaceChanged(); await __settle(); await new Promise((done) => setTimeout(done, 100));
      const foldedInA = [...document.querySelectorAll('.flow-side')].every((side) => side.classList.contains('is-collapsed'));
      document.querySelector('.flow-fold-all').click(); await __settle();
      return !!savedA && openInB && foldedInA && document.querySelector('.flow-fold-all').textContent.includes('Collapse all');
    `);
    await check('rosterWhenNothingSelected', `
      document.querySelector('.flow-stage').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await __settle();
      return document.querySelectorAll('.flow-roster-item').length === 5;
    `);
    await shot('07-roster');
    await check('noOverflow', `return document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.flow-node-actions')].every((row) => row.scrollWidth <= row.clientWidth + 1 && row.getBoundingClientRect().right <= row.closest('.flow-node').getBoundingClientRect().right + 1);`);
    win.setContentSize(390, 844);
    await new Promise((done) => setTimeout(done, 250));
    // Stacked panels hold all they show: nothing in Add an agent spills under the canvas.
    await check('narrow', `const stage = document.querySelector('.flow-stage').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.flow-palette-item')].every((item) => item.getBoundingClientRect().bottom <= stage.top + 1);`);
    await shot('08-narrow');
    console.log('FLOW_PAGE_RESULTS=' + JSON.stringify(results));
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
