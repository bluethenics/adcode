const { app, BrowserWindow } = require('electron');
const { readFileSync, mkdtempSync, writeFileSync, mkdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve, join } = require('node:path');
const ts = require('typescript');
const output = process.env.ADCODE_CONNECT_SCREENSHOTS && process.env.ADCODE_CONNECT_SCREENSHOTS !== '1' ? resolve(process.env.ADCODE_CONNECT_SCREENSHOTS) : mkdtempSync(join(tmpdir(), 'adcode-connect-review-'));
mkdirSync(output, { recursive: true });
app.setPath('userData', join(output, 'profile'));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 850, webPreferences: { backgroundThrottling: false } });
  try {
    win.webContents.on('console-message', event => {
      if (event.level === 'error') console.error(event.message);
    });
    await win.loadURL('about:blank');
    win.setContentSize(1100, 850);
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    const renderer = resolve(__dirname, '../../src/renderer');
    const css = ['tokens', 'workbench', 'settings', 'ai', 'design-system', 'connect']
      .map(name => readFileSync(join(renderer, 'styles', name + '.css'), 'utf8')).join('\n');
    const compile = file => ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const connections = compile(resolve(__dirname, '../../../../packages/ai/src/connections.ts'));
    const view = compile(join(renderer, 'ai/connectView.ts'));
    const accountsView = compile(join(renderer, 'ai/connectAccounts.ts'));
    const results = await win.webContents.executeJavaScript(`(async () => {
      const style = document.createElement('style'); style.textContent = ${JSON.stringify(css)} + ' body{display:block;padding:20px;overflow:auto} .fixture{height:760px;width:980px;border:1px solid var(--border-hairline);border-radius:16px;overflow:hidden}'; document.head.append(style);
      document.documentElement.dataset.theme = 'dark';
      const exports = {}; ${connections}
      const require = () => exports;
      // The CLI tab's helpers: the desktop surface, and a plain element standing in for a mascot.
      exports.isWebSurface = () => false;
      exports.defaultMascotFor = () => ({ shape: 'circle', color: 'blue' });
      exports.createAgentMascot = () => ({ element: document.createElement('span') });
      exports.cliConnectPlan = (provider, active) => ({ kind: 'use', label: active === provider.id ? 'Connected' : 'Connect' });
      exports.connectCli = async () => 'Connected.';
      ${accountsView}
      ${view}
      const make = (id, displayName, hasKey, needsKey, models) => ({ id, displayName, hasKey, needsKey, models, transport: 'native', doc: null });
      const model = (id, name, reasoning = false) => ({ id, name, reasoning, toolCall: true });
      let state = { providers: [
        make('anthropic', 'Anthropic', false, true, [model('claude-fast', 'Fast model'), model('claude-reasoning', 'Reasoning model', true)]),
        make('openai', 'OpenAI', true, true, [model('openai-default', 'Default model')]),
        make('local', 'Local models', false, false, [model('local-model', 'Local model')]),
        { ...make('cli-claude', 'Claude Code (CLI)', true, false, [model('default', 'Default (recommended)'), model('opus', 'Opus')]), cli: { id: 'claude', name: 'Claude Code', command: 'claude', installed: true, version: '2.1.284', headless: true, signIn: 'claude', install: '', docs: '' } },
      ], activeProvider: 'openai', activeModel: 'openai-default', ready: true, connections: [], customBaseUrl: '', catalogueTakenOn: '2026-09-12', catalogueIsLive: false };
      let failLoad = true, keyAccepted = false, savedKeys = 0, changed;
      const account = (id, label, extra) => ({ id, cli: 'claude', label, location: '~/.claude', active: false, signedIn: true, method: 'subscription', email: null, name: null, organization: null, plan: null, planUntil: null, sources: [{ path: '~/.claude.json', found: true, changedAt: Date.UTC(2026, 11, 2, 17, 24) }], readAt: Date.now(), ...extra });
      let accounts = [
        account('default', 'Default', { active: true, email: 'me@example.test', plan: 'Pro' }),
        account('claude-a1', 'Work', { location: '~/AppData/cli-accounts/claude-a1', email: 'work@example.test' }),
        account('claude-b2', 'Spare', { location: '~/AppData/cli-accounts/claude-b2', signedIn: false, method: null }),
        { ...account('default', 'Default', { active: true, email: 'codex@example.test', plan: 'Plus' }), cli: 'codex', sources: [{ path: '~/.codex/auth.json', found: false, changedAt: null }] },
      ];
      const accountCalls = [];
      const accountsNow = () => ({ accounts });
      const cliAccounts = {
        list: async () => { accountCalls.push('list'); return accountsNow(); },
        add: async (cli, label) => { accounts = [...accounts, account('claude-new', label, { signedIn: false, method: null })]; accountCalls.push('add:' + label); return { id: 'claude-new', view: accountsNow() }; },
        use: async (cli, id) => { accounts = accounts.map(one => one.cli === cli ? { ...one, active: one.id === id } : one); accountCalls.push('use:' + id); return accountsNow(); },
        rename: async (id, label) => { accounts = accounts.map(one => one.id === id ? { ...one, label } : one); return accountsNow(); },
        remove: async id => { accounts = accounts.filter(one => one.id !== id); accountCalls.push('remove:' + id); return accountsNow(); },
        signIn: (one, command) => { accountCalls.push('signIn:' + one.id + ':' + command); },
      };
      const fixture = document.createElement('div'); fixture.className = 'fixture'; document.body.append(fixture);
      const result = {};
      const ui = exports.createConnectView({
        onStatusChanged: listener => { changed = listener; return () => { changed = undefined; }; },
        status: async () => { if (failLoad) throw new Error('Providers could not be loaded'); return state; },
        checkKey: async () => ({ ok: keyAccepted, message: 'Key was rejected' }),
        setKey: async id => { savedKeys++; state = { ...state, providers: state.providers.map(p => p.id === id ? { ...p, hasKey: true } : p) }; return state; },
        clearKey: async () => { throw new Error('Password store unavailable'); },
        write: async (id, value) => {
          if (id === 'adcode.ai.provider') state = { ...state, activeProvider: value };
          if (id === 'adcode.ai.model') state = { ...state, activeModel: value };
          if (id === 'adcode.ai.connections') state = { ...state, connections: JSON.parse(value) };
        }, requestOpen() {}, requestClose() {}, cliAccounts,
      });
      fixture.append(ui.element); ui.shown();
      const settle = () => new Promise(resolve => setTimeout(resolve, 70));
      const clickText = text => [...fixture.querySelectorAll('button')].find(button => button.textContent === text).click();
      const clickTab = label => fixture.querySelector('[role="tab"][aria-label="' + label + '"]').click();
      const selectedTab = () => fixture.querySelector('[role="tab"][aria-selected="true"]').getAttribute('aria-label');
      await settle();
      result.freeTabFirst = selectedTab() === 'Free models';
      result.sideTabs = [...fixture.querySelectorAll('[role="tab"]')].map(tab => tab.getAttribute('aria-label')).join('|') === 'Free models|Coding CLIs|Accounts|API keys' && fixture.querySelector('[role="tablist"]').getAttribute('aria-orientation') === 'vertical';
      result.searchFocus = document.activeElement === fixture.querySelector('.connect-searchbar .settings-search');
      result.loadError = !!fixture.querySelector('[role=alert]');
      failLoad = false; clickText('Try again'); await settle();
      clickTab('API keys');
      result.retry = fixture.querySelectorAll('.connect-row').length === 2 && !fixture.querySelector('[role=alert]');
      fixture.querySelector('.connect-row').click();
      result.providerFocus = document.activeElement.matches('.connect-row[aria-pressed=true]');
      const search = fixture.querySelector('.connect-model-search'); search.value = 'reasoning'; search.dispatchEvent(new Event('input'));
      result.modelSearch = fixture.querySelectorAll('.connect-model:not([hidden])').length === 1;
      search.value = 'missing'; search.dispatchEvent(new Event('input'));
      result.emptySearch = fixture.querySelector('.connect-model-count').textContent === 'No models match your search.';
      search.value = ''; search.dispatchEvent(new Event('input'));
      fixture.querySelector('.connect-show-key').click();
      result.showKey = fixture.querySelector('.connect-key-row input').type === 'text' && fixture.querySelector('.connect-show-key').getAttribute('aria-pressed') === 'true';
      fixture.querySelector('.connect-show-key').click();
      const key = fixture.querySelector('.connect-key-row input'); key.value = 'test-fixture-only'; clickText('Check and save'); await settle();
      result.rejectedKeyNotSaved = savedKeys === 0 && fixture.querySelector('.connect-result[data-tone=error]').textContent === 'Key was rejected';
      result.retryEnabled = [...fixture.querySelectorAll('button')].some(button => button.textContent === 'Check and save' && !button.disabled);
      keyAccepted = true; clickText('Check and save'); await settle();
      result.verifiedKeySaved = savedKeys === 1 && state.activeProvider === 'anthropic' && fixture.querySelector('.connect-key-row input').value === '';
      fixture.querySelectorAll('.connect-model')[1].click(); await settle();
      result.modelSelection = state.activeModel === 'claude-reasoning' && fixture.querySelector('.connect-model[aria-pressed=true]')?.textContent.includes('Reasoning model');
      result.savedKeyDisclosure = !fixture.querySelector('.connect-key-section').open;
      fixture.querySelector('.connect-key-section').open = true;
      clickText('Forget key'); await settle();
      result.forgetFailureVisible = fixture.querySelector('.connect-result[data-tone=error]')?.textContent === 'Password store unavailable';
      clickText('+ Add connection');
      result.profileFocus = document.activeElement.getAttribute('aria-label') === 'Connection name' && fixture.querySelectorAll('.connect-row[aria-pressed=true]').length === 0;
      clickText('Use NVIDIA NIM preset');
      result.preset = fixture.querySelector('[aria-label="API base URL"]').value === exports.NIM_BASE_URL;
      clickText('Back to provider');
      result.back = !!fixture.querySelector('.connect-key-section') && !!fixture.querySelector('.connect-row[aria-pressed=true]');
      result.responsive = true;
      for (const width of [980, 600, 360]) {
        fixture.style.width = width + 'px'; await settle();
        const panel = fixture.querySelector('.connect-panel');
        const detail = fixture.querySelector('.connect-detail');
        const close = fixture.querySelector('.connect-header > button');
        const footer = fixture.querySelector('.connect-footer');
        result.responsive &&= panel.scrollWidth <= panel.clientWidth + 1 && detail.scrollWidth <= detail.clientWidth + 1 && close.getBoundingClientRect().right <= panel.getBoundingClientRect().right && footer.getBoundingClientRect().bottom <= panel.getBoundingClientRect().bottom + 1;
      }
      fixture.style.width = '980px';
      fixture.querySelector('.connect-detail').scrollTop = 0;
      const unfinishedKey = fixture.querySelector('.connect-key-row input');
      unfinishedKey.value = 'unfinished-fixture-key';
      state = { ...state, providers: [...state.providers, make('tagflow', 'Tagflow AI (included)', true, false, [model('tagflow-coder', 'Included coder')])] };
      changed(); await settle();
      result.includedAppearsWithoutReopening = fixture.querySelector('.connect-free-panel').textContent.includes('Included coder');
      result.discoveryKeepsUnfinishedKey = fixture.querySelector('.connect-key-row input') === unfinishedKey && unfinishedKey.value === 'unfinished-fixture-key';
      result.includedPrivacy = fixture.querySelector('.connect-free-panel').textContent.includes('Messages and project context pass through ADCode');
      result.includedNoKey = !fixture.querySelector('.connect-free-panel input') && ![...fixture.querySelectorAll('.connect-row')].some(row => row.textContent.includes('Tagflow AI'));
      result.privacyCollapsed = !fixture.querySelector('.connect-free-disclosure').open && fixture.querySelector('.connect-free-disclosure summary').textContent === 'Usage & privacy';
      clickTab('Free models');
      result.freeOnlyReadyModels = fixture.querySelector('.connect-free-panel').textContent.includes('Included coder') && !fixture.querySelector('.connect-free-panel').textContent.includes('OpenAI') && fixture.querySelectorAll('.connect-free-model').length === 1;
      fixture.querySelector('.connect-free-model button').click(); await settle();
      result.includedSelected = state.activeProvider === 'tagflow' && state.activeModel === 'tagflow-coder';
      result.freeInUse = fixture.querySelector('.connect-free-model button').textContent === 'In use';
      result.selectedCardVisible = fixture.querySelector('.connect-free-model').dataset.current === 'true';
      const freeTab = fixture.querySelector('[role="tab"][aria-selected="true"]');
      freeTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      result.keyboardTabs = selectedTab() === 'Coding CLIs' && fixture.querySelector('.connect-free-panel').hidden && !fixture.querySelector('.connect-cli-panel').hidden;
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      result.keyboardTabs &&= selectedTab() === 'Free models';

      // One search over every tab: models, CLIs, accounts and providers, each with its action.
      fixture.style.width = '980px'; await settle();
      const globalSearch = fixture.querySelector('.connect-searchbar .settings-search');
      const type = async text => { globalSearch.value = text; globalSearch.dispatchEvent(new Event('input')); await settle(); };
      await type('reasoning');
      const hitTabs = () => [...fixture.querySelectorAll('.connect-hits')].map(group => group.dataset.tab).join('|');
      result.searchAcrossTabs = !fixture.querySelector('.connect-hits-panel').hidden && fixture.querySelector('.connect-free-panel').hidden && hitTabs() === 'all' && fixture.querySelector('.connect-hit strong').textContent === 'Reasoning model' && fixture.querySelector('.connect-search-count').textContent === '1 result';
      await type('work example');
      result.searchFindsAccounts = hitTabs() === 'accounts' && fixture.querySelector('.connect-hit span').textContent.includes('work@example.test');
      await type('opus');
      result.searchFindsCliModels = hitTabs() === 'cli' && fixture.querySelector('.connect-hit button').textContent === 'Use';
      fixture.querySelector('.connect-hit button').click(); await settle();
      result.searchUsesModel = state.activeProvider === 'cli-claude' && state.activeModel === 'opus';
      await type('zzz-nothing');
      result.searchEmpty = fixture.querySelector('.connect-hits-panel .empty-hint')?.textContent.includes('Nothing matches') === true && fixture.querySelector('[role="tab"][aria-label="Accounts"]').dataset.matches === '0';
      globalSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await settle();
      result.escapeClearsSearch = globalSearch.value === '' && fixture.querySelector('.connect-hits-panel').hidden && !fixture.querySelector('.connect-free-panel').hidden;

      // Accounts: every account with only what was read, switching, sign-in, and a two-click remove.
      clickTab('Accounts'); await settle();
      const accountRows = () => [...fixture.querySelectorAll('.connect-account')];
      result.accountsListed = accountRows().length === 4 && fixture.querySelectorAll('.connect-account-group').length === 2;
      const work = () => accountRows().find(row => row.textContent.includes('Work'));
      const spare = () => accountRows().find(row => row.textContent.includes('Spare'));
      result.accountsHonest = accountRows()[0].textContent.includes('Pro plan') && work().textContent.includes('Plan not recorded on this computer') && spare().querySelector('.connect-account-who').textContent === 'Not signed in' && accountRows()[3].querySelector('.connect-account-source').textContent.includes('not found');
      [...work().querySelectorAll('button')].find(button => button.textContent === 'Use').click(); await settle();
      result.accountSwitch = accountCalls.includes('use:claude-a1') && work().dataset.active === 'true' && work().textContent.includes('In use');
      [...spare().querySelectorAll('button')].find(button => button.textContent === 'Sign in').click(); await settle();
      result.accountSignIn = accountCalls.includes('signIn:claude-b2:claude');
      const remove = () => [...spare().querySelectorAll('button')].find(button => button.classList.contains('connect-account-remove'));
      remove().click(); await settle();
      result.removeAsksFirst = !accountCalls.some(call => call.startsWith('remove:')) && remove().textContent === 'Remove for good?';
      remove().click(); await settle();
      result.removeSecondClick = accountCalls.includes('remove:claude-b2') && accountRows().length === 3;
      clickText('+ Add account'); await settle();
      const name = fixture.querySelector('.connect-account-add input'); name.value = 'Personal';
      fixture.querySelector('.connect-account-add').requestSubmit(); await settle();
      result.accountAdd = accountCalls.includes('add:Personal') && accountCalls.includes('signIn:claude-new:claude') && accountRows().some(row => row.textContent.includes('Personal'));
      clickTab('Free models'); await settle();
      fixture.style.width = '360px'; await settle();
      result.freeResponsive = fixture.querySelector('.connect-panel').scrollWidth <= fixture.querySelector('.connect-panel').clientWidth + 1 && fixture.querySelector('.connect-free-panel').scrollWidth <= fixture.querySelector('.connect-free-panel').clientWidth + 1;
      window.__connectScene = async () => {
        state = { ...state, providers: [
          { ...make('tagflow', 'Included AI', true, false, [{ ...model('tagflow-code-27b', 'Tagflow Code 27B'), recommended: true, contextWindow: 32768, note: 'Included with your account’s daily allowance.' }]) },
          { ...make('ollama', 'Ollama', true, false, [{ ...model('qwen2.5-coder:7b-instruct-q4_K_M', 'qwen2.5-coder:7b-instruct-q4_K_M'), recommended: true }]), local: { installed: true, running: true, models: ['qwen2.5-coder:7b-instruct-q4_K_M'] } },
        ], activeProvider: 'tagflow', activeModel: 'tagflow-code-27b' };
        ui.shown(); await settle();
      };
      window.__accountsScene = async () => {
        accounts = [
          account('default', 'Default', { active: false, email: 'me@example.test', plan: 'Pro' }),
          account('claude-a1', 'Work', { active: true, location: '~/AppData/cli-accounts/claude-a1', email: 'work@example.test', plan: 'Max' }),
          { ...account('default', 'Default', { active: true, email: 'codex@example.test', plan: 'Plus', planUntil: '2027-01-03T00:00:00Z' }), cli: 'codex', sources: [{ path: '~/.codex/auth.json', found: true, changedAt: Date.UTC(2026, 10, 24, 21, 14) }] },
        ];
        ui.shown(); await settle();
        clickTab('Accounts'); await settle(); await settle();
      };
      window.__cliScene = async () => {
        const cliView = (id, name, version, account) => ({ id, name, command: id, installed: true, version, headless: true, signIn: id, install: "", docs: "", account });
        state = { ...state, providers: [...state.providers.filter(p => !p.id.startsWith("cli-")),
          { ...make("cli-claude", "Claude Code (CLI)", true, false, [{ ...model("default", "Default (recommended)"), note: "Opus 5.5 · Best for everyday, complex tasks" }, { ...model("opus", "Opus 5.5"), note: "For complex work and everyday tasks" }, { ...model("sonnet", "Sonnet 5.5"), note: "Most efficient for simpler tasks" }]), cli: cliView("claude", "Claude Code", "2.1.284 (Claude Code)", accounts.find(one => one.cli === "claude" && one.active)) },
          { ...make("cli-codex", "Codex CLI", true, false, [model("default", "Codex CLI’s default model"), { ...model("gpt-6-luna", "GPT-6-Luna"), note: "Fast and affordable model for easier tasks." }]), cli: cliView("codex", "Codex CLI", "codex-cli 0.172.0", accounts.find(one => one.cli === "codex" && one.active)) },
        ], activeProvider: "cli-claude", activeModel: "opus" };
        ui.shown(); changed(); await settle();
        clickTab("Coding CLIs"); await settle(); await settle();
      };
      window.__searchScene = async () => {
        clickTab('Free models'); await settle();
        const box = fixture.querySelector('.connect-searchbar .settings-search'); box.value = 'o'; box.dispatchEvent(new Event('input')); await settle();
      };
      ui.hidden();
      return result;
    })().catch(error => ({ fixtureError: error.stack }))`);
    if (results.fixtureError) throw new Error(results.fixtureError);
    if (process.env.ADCODE_CONNECT_SCREENSHOTS) {
      await win.webContents.executeJavaScript('window.__connectScene()');
      win.setPosition(-4000, 0); win.showInactive();
      const shoot = async (name, width) => {
        win.setContentSize(width + 40, 740);
        await win.webContents.executeJavaScript(`document.querySelector('.fixture').style.width = '${width}px'; document.querySelector('.fixture').style.height = '680px'; document.querySelector('.connect-free-panel').scrollTop = 0;`);
        await new Promise(resolve => setTimeout(resolve, 220));
        writeFileSync(join(output, `${name}-${width}.png`), (await win.webContents.capturePage()).toPNG());
      };
      for (const width of [1000, 600, 360]) await shoot('connect', width);
      await win.webContents.executeJavaScript('window.__accountsScene()');
      for (const width of [1000, 600]) await shoot('accounts', width);
      await win.webContents.executeJavaScript('window.__cliScene()');
      await shoot('cli', 1000);
      await win.webContents.executeJavaScript('window.__searchScene()');
      await shoot('search', 1000);
      console.log('CONNECT_SCREENSHOTS=' + output);
    }
    console.log('CONNECT_RESULTS=' + JSON.stringify(results));
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { win.destroy(); app.exit(process.exitCode || 0); }
});
