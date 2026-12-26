/* Palms-agent settings: LLM profiles, provider connections, and workspace options. */
(function () {
  'use strict';

  var STORE = {
    conversations: 'palms-agent:conversations',
    settings: 'palms-agent:canvas-settings',
    profiles: 'palms-agent:llm-profiles',
    connections: 'palms-agent:provider-connections'
  };

  var DEFAULT_SETTINGS = {
    repo: 'areturns13-code/palms-agent',
    branch: 'main',
    model: 'gpt-5.6',
    mode: 'code',
    workspace: 'Personal Workspace'
  };

  var DEFAULT_PROFILES = [{ id: 'default', name: 'Default', model: 'gpt-5.6', isDefault: true }];

  var REPO_URL = 'https://github.com/areturns13-code/palms-agent';

  var ICONS = {
    llm: '<path d="M8 8h8v8H8z"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
    router: '<circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="12" r="2.2"/><path d="M8 6.8c4 1 6 2.6 8 4.4M8 17.2c4-1 6-2.6 8-4.4"/>',
    agent: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9.5 16.2h5"/>',
    condenser: '<path d="M7 15a4 4 0 0 1 .6-7.95 5 5 0 0 1 9.4 1.4A3.4 3.4 0 0 1 17 15z"/><path d="M9 18.5h6"/>',
    shield: '<path d="m12 3.8 7 3.5v5.2c0 3.8-2.7 6.9-7 7.7-4.3-.8-7-3.9-7-7.7V7.3z"/><path d="m9.2 12.1 2 2 3.7-3.9"/>',
    key: '<circle cx="8.5" cy="12" r="3.5"/><path d="M12 12h9M18 12v3M15.5 12v2.2"/>',
    mcp: '<rect x="4" y="5" width="16" height="14" rx="2.4"/><path d="M4 9.5h16M9.5 13h.01M13 13h.01"/>',
    skills: '<path d="m12 3.6 7 3.9v8.9l-7 3.9-7-3.9V7.5z"/><path d="m5 7.5 7 4 7-4M12 11.5V20"/>',
    integrations: '<path d="M9 4v4M15 4v4"/><path d="M7.5 8h9v3.2a4.5 4.5 0 0 1-9 0z"/><path d="M12 15.7V20"/>',
    billing: '<rect x="3.5" y="6" width="17" height="12" rx="2.4"/><path d="M3.5 10h17"/>',
    user: '<circle cx="12" cy="8.4" r="3.4"/><path d="M5 19.4a7 7 0 0 1 14 0"/>',
    app: '<rect x="4" y="5" width="16" height="14" rx="2.4"/><path d="M4 9h16M13.5 9v10"/>'
  };

  var SECTIONS = [
    { id: 'language-model', label: 'Language Model (LLM)', icon: 'llm' },
    { id: 'model-router', label: 'Model Router', icon: 'router' },
    { id: 'agent', label: 'Agent', icon: 'agent' },
    { id: 'condenser', label: 'Condenser', icon: 'condenser' },
    { id: 'verification', label: 'Verification', icon: 'shield' },
    { id: 'api-keys', label: 'API Keys', icon: 'key' },
    { id: 'secrets', label: 'Secrets', icon: 'key' },
    { id: 'mcp', label: 'MCP', icon: 'mcp' },
    { id: 'skills', label: 'Skills', icon: 'skills' },
    { id: 'integrations', label: 'Integrations', icon: 'integrations' },
    { divider: true },
    { id: 'billing', label: 'Billing & Credits', icon: 'billing' },
    { divider: true },
    { id: 'user-settings', label: 'User Settings', icon: 'user' },
    { id: 'application-settings', label: 'Application Settings', icon: 'app' }
  ];

  var INFO = {
    'model-router': {
      title: 'Model Router',
      lead: 'Send different kinds of work to different profiles.',
      items: [
        'Palms-agent runs on a single model per workflow run, taken from the default profile.',
        'To compare models, add profiles above and switch which one is default before triggering a run.',
        'Routing rules by task type are not wired into <code>.github/workflows/palms-agent.yml</code> yet.'
      ],
      links: [{ label: 'Workflow file', href: REPO_URL + '/blob/main/.github/workflows/palms-agent.yml' }]
    },
    condenser: {
      title: 'Condenser',
      lead: 'Keep long runs inside the context window.',
      items: [
        'The OpenHands SDK condenses history automatically as a conversation grows.',
        'Nothing to configure here: <code>agent.py</code> creates the conversation with the SDK defaults.',
        'If a run drifts, reduce scope in the issue instead of raising limits.'
      ],
      links: [{ label: 'agent.py', href: REPO_URL + '/blob/main/agent.py' }]
    },
    verification: {
      title: 'Verification',
      lead: 'Evidence that a change works, not a claim that it does.',
      items: [
        'Every task must run the repository tests, linters, and build before reporting back.',
        'A run only reports success after the commands it names have actually passed.',
        'Draft pull requests, never pushes to <code>main</code>, and never secrets in a diff.'
      ],
      links: [{ label: 'prompts/system.md', href: REPO_URL + '/blob/main/prompts/system.md' }]
    },
    'api-keys': {
      title: 'API Keys',
      lead: 'Credentials live in GitHub, never in this page.',
      items: [
        'The workflow reads <code>LLM_API_KEY</code> from repository secrets on each run.',
        'Optional <code>LLM_MODEL</code> lives under repository variables.',
        'This page only stores labels such as profile names, so a leaked browser cache exposes no key.'
      ],
      links: [
        { label: 'Repository secrets', href: REPO_URL + '/settings/secrets/actions' },
        { label: 'Repository variables', href: REPO_URL + '/settings/variables/actions' }
      ]
    },
    secrets: {
      title: 'Secrets',
      lead: 'What the agent may read, and what it must never print.',
      items: [
        'Secrets are injected as environment variables at run time by GitHub Actions.',
        '<code>.env</code> files and credentials must never be committed; they are ignored by <code>.gitignore</code>.',
        'If a task needs a secret that is missing, the agent stops and reports the exact blocker.'
      ],
      links: [{ label: '.gitignore', href: REPO_URL + '/blob/main/.gitignore' }]
    },
    mcp: {
      title: 'MCP',
      lead: 'Model Context Protocol servers extend what the agent can reach.',
      items: [
        'This deployment runs the SDK agent with file editor, terminal, and task tools only.',
        'No MCP servers are registered, so every tool the agent uses is visible in <code>agent.py</code>.',
        'Add servers there if you want browser or database tools later.'
      ],
      links: [{ label: 'agent.py', href: REPO_URL + '/blob/main/agent.py' }]
    },
    skills: {
      title: 'Skills',
      lead: 'Repository context the agent loads before it starts work.',
      items: [
        'The microagent at <code>.openhands/microagents/repo.md</code> mirrors the operating instructions.',
        'It defines the intro comment, the five-step workflow, and the hard guardrails.',
        'Edit the prompt there and in <code>prompts/system.md</code> to keep both copies identical.'
      ],
      links: [
        { label: 'Microagent', href: REPO_URL + '/blob/main/.openhands/microagents/repo.md' },
        { label: 'prompts/system.md', href: REPO_URL + '/blob/main/prompts/system.md' }
      ]
    },
    billing: {
      title: 'Billing & Credits',
      lead: 'Runs are billed to your model provider, not to this page.',
      items: [
        'Each workflow run calls your provider with the key stored in <code>LLM_API_KEY</code>.',
        'Actions minutes are billed to the repository owner on the account plan.',
        'Watch usage in the provider dashboard and in the repository Actions tab.'
      ],
      links: [
        { label: 'Actions usage', href: REPO_URL + '/actions' },
        { label: 'GitHub billing', href: 'https://github.com/settings/billing' }
      ]
    }
  };

  var state = {
    settings: {},
    profiles: [],
    connections: [],
    github: null
  };

  var gh = window.PalmsGitHub;

  function read(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      showToast('Could not save — browser storage is unavailable.');
    }
  }

  function load() {
    state.settings = Object.assign({}, DEFAULT_SETTINGS, read(STORE.settings, {}) || {});
    state.profiles = read(STORE.profiles, null) || DEFAULT_PROFILES.slice();
    state.connections = read(STORE.connections, []) || [];
    state.github = gh ? gh.load() : null;
    if (!state.profiles.length) {
      state.profiles = DEFAULT_PROFILES.slice();
    }
  }

  function saveSettings() {
    write(STORE.settings, state.settings);
  }

  function saveProfiles() {
    write(STORE.profiles, state.profiles);
    var active = defaultProfile();
    if (active) {
      state.settings.model = active.model;
      saveSettings();
    }
  }

  function saveConnections() {
    write(STORE.connections, state.connections);
  }

  function defaultProfile() {
    return state.profiles.filter(function (profile) {
      return profile.isDefault;
    })[0] || state.profiles[0];
  }

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }

  function icon(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  }

  function uid() {
    return 'p' + Math.random().toString(36).slice(2, 8);
  }

  /* ---------- Rendering ---------- */

  var dom = {
    shell: document.querySelector('.settings-shell'),
    nav: document.getElementById('settings-nav'),
    navList: document.getElementById('settings-nav-list'),
    navClose: document.getElementById('settings-nav-close'),
    menuBtn: document.getElementById('settings-menu-btn'),
    scrim: document.getElementById('settings-scrim'),
    content: document.getElementById('settings-content'),
    toast: document.getElementById('settings-toast'),
    profileModal: document.getElementById('profile-modal'),
    profileForm: document.getElementById('profile-form'),
    connectionModal: document.getElementById('connection-modal'),
    connectionForm: document.getElementById('connection-form')
  };

  function currentSection() {
    var id = (window.location.hash || '').replace('#', '') || 'language-model';
    var found = SECTIONS.filter(function (section) {
      return section.id === id;
    })[0];
    return found ? found.id : 'language-model';
  }

  function renderNav() {
    var active = currentSection();
    dom.navList.innerHTML = SECTIONS.map(function (section) {
      if (section.divider) {
        return '<div class="settings-nav-divider"></div>';
      }
      var isActive = section.id === active;
      return (
        '<button class="settings-nav-item" type="button" data-section="' + section.id + '"' +
        (isActive ? ' aria-current="page"' : '') +
        '>' + icon(section.icon) + '<span>' + esc(section.label) + '</span></button>'
      );
    }).join('');
  }

  function sectionHead(title, action) {
    return (
      '<div class="settings-section-head"><h3>' + esc(title) + '</h3>' + (action || '') + '</div>'
    );
  }

  function profileCards() {
    if (!state.profiles.length) {
      return '<p class="settings-empty">No profiles yet.</p>';
    }
    return state.profiles.map(function (profile) {
      return (
        '<article class="settings-card">' +
        '<div class="settings-card-head">' +
        '<span class="settings-card-title">' + esc(profile.name) + '</span>' +
        (profile.isDefault ? '<span class="settings-badge">Default</span>' : '') +
        '</div>' +
        '<p class="settings-card-sub">' + esc(profile.model) + '</p>' +
        '<div class="settings-card-menu">' +
        '<button class="icon-btn tiny" type="button" data-menu="' + profile.id + '" aria-label="Profile options" aria-haspopup="menu">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="12" cy="5.5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="18.5" r="1.6"/></svg>' +
        '</button>' +
        '<div class="card-menu-list" id="menu-' + profile.id + '" hidden>' +
        '<button type="button" data-default="' + profile.id + '">Set as default</button>' +
        '<button type="button" class="danger" data-delete="' + profile.id + '">Delete profile</button>' +
        '</div>' +
        '</div>' +
        '</article>'
      );
    }).join('');
  }

  function connectionList() {
    if (!state.connections.length) {
      return '<p class="settings-empty">No provider connections yet.</p>';
    }
    return state.connections.map(function (connection) {
      return (
        '<article class="settings-card">' +
        '<div class="settings-card-head"><span class="settings-card-title">' + esc(connection.name) + '</span></div>' +
        '<p class="settings-card-sub">' + esc(connection.provider) + ' — key from <code>LLM_API_KEY</code></p>' +
        '<div class="settings-card-menu">' +
        '<button class="icon-btn tiny" type="button" data-delete-connection="' + connection.id + '" aria-label="Remove connection">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m7 7 10 10M17 7 7 17" stroke-linecap="round"/></svg>' +
        '</button></div>' +
        '</article>'
      );
    }).join('');
  }

  function renderLanguageModel() {
    return (
      '<section class="settings-panel">' +
      '<h2>Language Model (LLM)</h2>' +
      '<p class="settings-lead">Model, API key, and options for the agent.</p>' +
      '<div class="settings-section">' +
      sectionHead('Available Profiles', '<button class="btn btn-primary" type="button" id="add-profile">Add LLM Profile</button>') +
      profileCards() +
      '</div>' +
      '<div class="settings-section">' +
      sectionHead('Provider Connections', '<button class="btn btn-ghost" type="button" id="add-connection">Add Provider Connection</button>') +
      '<p class="settings-note">Shared API keys that LLM profiles can reference by name.</p>' +
      '<div class="settings-connections">' + connectionList() + '</div>' +
      '</div>' +
      '<ul class="settings-list">' +
      '<li>The default profile supplies <code>LLM_MODEL</code> on the next workflow run.</li>' +
      '<li>Keys stay in the <code>LLM_API_KEY</code> repository secret; this page only stores labels.</li>' +
      '</ul>' +
      '<div class="settings-links">' +
      '<a class="btn btn-ghost" href="' + REPO_URL + '/settings/secrets/actions" target="_blank" rel="noopener noreferrer">Repository secrets ↗</a>' +
      '<a class="btn btn-ghost" href="' + REPO_URL + '/settings/variables/actions" target="_blank" rel="noopener noreferrer">Repository variables ↗</a>' +
      '</div>' +
      '</section>'
    );
  }

  function renderAgent() {
    return (
      '<section class="settings-panel">' +
      '<h2>Agent</h2>' +
      '<p class="settings-lead">Which repository, branch, and workspace the canvas talks to.</p>' +
      '<form class="settings-form settings-section" id="agent-form">' +
      '<label class="field"><span class="field-label">Repository</span>' +
      '<input class="field-input" id="agent-repo" value="' + esc(state.settings.repo) + '" placeholder="owner/repo" autocomplete="off" /></label>' +
      '<label class="field"><span class="field-label">Base branch</span>' +
      '<input class="field-input" id="agent-branch" value="' + esc(state.settings.branch) + '" placeholder="main" autocomplete="off" /></label>' +
      '<label class="field"><span class="field-label">Workspace name</span>' +
      '<input class="field-input" id="agent-workspace" value="' + esc(state.settings.workspace) + '" placeholder="Personal Workspace" autocomplete="off" /></label>' +
      '<p class="field-hint">Draft pull requests always target the base branch. <code>main</code> is never pushed to directly.</p>' +
      '<div class="settings-form-actions"><button class="btn btn-primary" type="submit">Save</button></div>' +
      '</form>' +
      '</section>'
    );
  }

  function renderUserSettings() {
    return (
      '<section class="settings-panel">' +
      '<h2>User Settings</h2>' +
      '<p class="settings-lead">Local preferences for this browser.</p>' +
      '<ul class="settings-list settings-section">' +
      '<li>Signed in as <code>areturns13-code</code> via GitHub Actions.</li>' +
      '<li>Conversations and settings stay in this browser’s local storage.</li>' +
      '</ul>' +
      '<div class="settings-links">' +
      '<button class="btn btn-ghost" type="button" id="clear-conversations">Clear conversations</button>' +
      '<a class="btn btn-ghost" href="' + REPO_URL + '" target="_blank" rel="noopener noreferrer">GitHub profile ↗</a>' +
      '</div>' +
      '</section>'
    );
  }

  function renderApplicationSettings() {
    return (
      '<section class="settings-panel">' +
      '<h2>Application Settings</h2>' +
      '<p class="settings-lead">Defaults for the canvas.</p>' +
      '<form class="settings-form settings-section" id="app-form">' +
      '<label class="field"><span class="field-label">Default mode</span>' +
      '<select class="field-input" id="app-mode">' +
      '<option value="code"' + (state.settings.mode === 'code' ? ' selected' : '') + '>Code</option>' +
      '<option value="automate"' + (state.settings.mode === 'automate' ? ' selected' : '') + '>Automate</option>' +
      '</select></label>' +
      '<div class="settings-form-actions"><button class="btn btn-primary" type="submit">Save</button></div>' +
      '</form>' +
      '<div class="settings-links">' +
      '<button class="btn btn-ghost" type="button" id="reset-local">Reset all local data</button>' +
      '</div>' +
      '</section>'
    );
  }

  function renderInfo(section) {
    var info = INFO[section];
    if (!info) {
      return '<section class="settings-panel"><h2>' + esc(section) + '</h2></section>';
    }
    var items = info.items.map(function (item) {
      return '<li>' + item + '</li>';
    }).join('');
    var links = (info.links || []).map(function (link) {
      return '<a class="btn btn-ghost" href="' + link.href + '" target="_blank" rel="noopener noreferrer">' + esc(link.label) + ' ↗</a>';
    }).join('');
    return (
      '<section class="settings-panel">' +
      '<h2>' + esc(info.title) + '</h2>' +
      '<p class="settings-lead">' + esc(info.lead) + '</p>' +
      '<ul class="settings-list settings-section">' + items + '</ul>' +
      (links ? '<div class="settings-links">' + links + '</div>' : '') +
      '</section>'
    );
  }

  function renderIntegrations() {
    var github = state.github;
    var status = github
      ? '<article class="settings-card">' +
        '<div class="settings-card-head"><span class="settings-badge live">Connected</span>' +
        '<span class="settings-card-title">@' + esc(github.login) + '</span></div>' +
        '<p class="settings-card-sub">Token stored ' + (gh && gh.isRemembered() ? 'on this device' : 'for this session') +
        '. Revoke it on GitHub when you are done.</p>' +
        '<div class="settings-card-menu">' +
        '<button class="icon-btn tiny" type="button" id="github-disconnect" aria-label="Disconnect GitHub">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m7 7 10 10M17 7 7 17" stroke-linecap="round"/></svg>' +
        '</button></div></article>'
      : '<p class="settings-empty">No GitHub account connected yet.</p>';

    return (
      '<section class="settings-panel">' +
      '<h2>Integrations</h2>' +
      '<p class="settings-lead">Run @Palms-agent on your repository straight from the canvas.</p>' +
      '<div class="settings-section">' +
      sectionHead('GitHub', '') +
      status +
      '</div>' +
      '<form class="settings-form settings-section" id="github-form">' +
      '<label class="field"><span class="field-label">Personal access token</span>' +
      '<input class="field-input" id="github-token" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_… or ghp_…" /></label>' +
      '<label class="settings-check"><input type="checkbox" id="github-remember" /> Keep it on this device</label>' +
      '<p class="field-hint">Fine-grained token for <code>' + esc(state.settings.repo) + '</code> with Actions, Contents, Pull requests, and Issues set to read and write. The token never leaves your browser except to call <code>api.github.com</code>, and the site never stores it in the repository.</p>' +
      '<div class="settings-form-actions"><button class="btn btn-primary" type="submit" id="github-save">' +
      (github ? 'Replace token' : 'Connect GitHub') +
      '</button></div>' +
      '</form>' +
      '<ul class="settings-list settings-section">' +
      '<li>The canvas dispatches <code>.github/workflows/palms-agent.yml</code> and shows the real run status.</li>' +
      '<li>Work still happens in GitHub Actions, so model credentials stay in the <code>LLM_API_KEY</code> secret.</li>' +
      '<li>Without a token the canvas stays a local preview and links you to a pre-filled issue.</li>' +
      '</ul>' +
      '<div class="settings-links">' +
      '<a class="btn btn-ghost" href="app.html">Create the GitHub App ↗</a>' +
      '<a class="btn btn-ghost" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">Create a token ↗</a>' +
      '<a class="btn btn-ghost" href="' + REPO_URL + '/actions" target="_blank" rel="noopener noreferrer">Workflow runs ↗</a>' +
      '</div>' +
      '</section>'
    );
  }

  function renderPanel() {
    var section = currentSection();
    if (section === 'language-model') {
      dom.content.innerHTML = renderLanguageModel();
    } else if (section === 'agent') {
      dom.content.innerHTML = renderAgent();
    } else if (section === 'user-settings') {
      dom.content.innerHTML = renderUserSettings();
    } else if (section === 'application-settings') {
      dom.content.innerHTML = renderApplicationSettings();
    } else if (section === 'integrations') {
      dom.content.innerHTML = renderIntegrations();
    } else {
      dom.content.innerHTML = renderInfo(section);
    }
    bindPanel(section);
    renderNav();
    dom.content.scrollTop = 0;
  }

  /* ---------- Interactions ---------- */

  function closeMenus() {
    document.querySelectorAll('.card-menu-list').forEach(function (menu) {
      menu.hidden = true;
    });
  }

  function bindPanel(section) {
    var addProfile = document.getElementById('add-profile');
    if (addProfile) {
      addProfile.addEventListener('click', function () {
        dom.profileForm.reset();
        dom.profileModal.hidden = false;
        document.getElementById('profile-name').focus();
      });
    }

    var addConnection = document.getElementById('add-connection');
    if (addConnection) {
      addConnection.addEventListener('click', function () {
        dom.connectionForm.reset();
        dom.connectionModal.hidden = false;
        document.getElementById('connection-name').focus();
      });
    }

    dom.content.querySelectorAll('[data-menu]').forEach(function (button) {
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        var menu = document.getElementById('menu-' + button.dataset.menu);
        var wasHidden = menu.hidden;
        closeMenus();
        menu.hidden = !wasHidden;
      });
    });

    dom.content.querySelectorAll('[data-default]').forEach(function (button) {
      button.addEventListener('click', function () {
        state.profiles.forEach(function (profile) {
          profile.isDefault = profile.id === button.dataset.default;
        });
        saveProfiles();
        closeMenus();
        renderPanel();
        showToast('Default profile updated.');
      });
    });

    dom.content.querySelectorAll('[data-delete]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (state.profiles.length === 1) {
          showToast('Keep at least one profile.');
          return;
        }
        var removed = state.profiles.filter(function (profile) {
          return profile.id === button.dataset.delete;
        })[0];
        state.profiles = state.profiles.filter(function (profile) {
          return profile.id !== button.dataset.delete;
        });
        if (removed && removed.isDefault) {
          state.profiles[0].isDefault = true;
        }
        saveProfiles();
        closeMenus();
        renderPanel();
        showToast('Profile removed.');
      });
    });

    dom.content.querySelectorAll('[data-delete-connection]').forEach(function (button) {
      button.addEventListener('click', function () {
        state.connections = state.connections.filter(function (connection) {
          return connection.id !== button.dataset.deleteConnection;
        });
        saveConnections();
        renderPanel();
        showToast('Connection removed.');
      });
    });

    var agentForm = document.getElementById('agent-form');
    if (agentForm) {
      agentForm.addEventListener('submit', function (event) {
        event.preventDefault();
        state.settings.repo = document.getElementById('agent-repo').value.trim() || DEFAULT_SETTINGS.repo;
        state.settings.branch = document.getElementById('agent-branch').value.trim() || 'main';
        state.settings.workspace = document.getElementById('agent-workspace').value.trim() || DEFAULT_SETTINGS.workspace;
        saveSettings();
        showToast('Workspace settings saved.');
      });
    }

    var appForm = document.getElementById('app-form');
    if (appForm) {
      appForm.addEventListener('submit', function (event) {
        event.preventDefault();
        state.settings.mode = document.getElementById('app-mode').value;
        saveSettings();
        showToast('Application settings saved.');
      });
    }

    var clearButton = document.getElementById('clear-conversations');
    if (clearButton) {
      clearButton.addEventListener('click', function () {
        write(STORE.conversations, []);
        showToast('Conversations cleared.');
      });
    }

    var githubForm = document.getElementById('github-form');
    if (githubForm) {
      githubForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var input = document.getElementById('github-token');
        var remember = document.getElementById('github-remember').checked;
        var button = document.getElementById('github-save');
        var token = input.value.trim();
        if (!token) {
          showToast('Paste a token first.');
          return;
        }
        button.disabled = true;
        button.textContent = 'Checking…';
        gh.connect(token, remember)
          .then(function (connection) {
            state.github = connection;
            renderPanel();
            showToast('Connected as @' + connection.login + '.');
          })
          .catch(function (error) {
            button.disabled = false;
            button.textContent = state.github ? 'Replace token' : 'Connect GitHub';
            showToast((error && error.message) || 'Could not connect to GitHub.');
          });
      });
    }

    var disconnectButton = document.getElementById('github-disconnect');
    if (disconnectButton) {
      disconnectButton.addEventListener('click', function () {
        gh.disconnect();
        state.github = null;
        renderPanel();
        showToast('Disconnected GitHub.');
      });
    }

    var resetButton = document.getElementById('reset-local');
    if (resetButton) {
      resetButton.addEventListener('click', function () {
        [STORE.settings, STORE.conversations, STORE.profiles, STORE.connections].forEach(function (key) {
          window.localStorage.removeItem(key);
        });
        load();
        renderPanel();
        showToast('Local data reset.');
      });
    }
  }

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(function () {
      dom.toast.hidden = true;
    }, 2400);
  }

  function closeNav() {
    dom.shell.classList.remove('nav-open');
    dom.scrim.hidden = true;
    dom.menuBtn.setAttribute('aria-expanded', 'false');
  }

  function openNav() {
    dom.shell.classList.add('nav-open');
    dom.scrim.hidden = false;
    dom.menuBtn.setAttribute('aria-expanded', 'true');
  }

  function bindShell() {
    dom.navList.addEventListener('click', function (event) {
      var button = event.target.closest('[data-section]');
      if (!button) {
        return;
      }
      window.location.hash = button.dataset.section;
      closeNav();
    });

    dom.menuBtn.addEventListener('click', openNav);
    dom.navClose.addEventListener('click', closeNav);
    dom.scrim.addEventListener('click', closeNav);

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (!dom.profileModal.hidden) {
          dom.profileModal.hidden = true;
        } else if (!dom.connectionModal.hidden) {
          dom.connectionModal.hidden = true;
        } else {
          closeNav();
          closeMenus();
        }
      }
    });

    document.addEventListener('click', function (event) {
      if (!event.target.closest('[data-menu]')) {
        closeMenus();
      }
    });

    document.querySelectorAll('[data-close-modal]').forEach(function (button) {
      button.addEventListener('click', function () {
        button.closest('.modal').hidden = true;
      });
    });

    [dom.profileModal, dom.connectionModal].forEach(function (modal) {
      modal.addEventListener('click', function (event) {
        if (event.target === modal) {
          modal.hidden = true;
        }
      });
    });

    dom.profileForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var name = document.getElementById('profile-name').value.trim();
      var model = document.getElementById('profile-model').value.trim();
      if (!name || !model) {
        return;
      }
      state.profiles.push({ id: uid(), name: name, model: model, isDefault: state.profiles.length === 0 });
      saveProfiles();
      dom.profileModal.hidden = true;
      renderPanel();
      showToast('Profile added.');
    });

    dom.connectionForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var name = document.getElementById('connection-name').value.trim();
      var provider = document.getElementById('connection-provider').value.trim();
      if (!name || !provider) {
        return;
      }
      state.connections.push({ id: uid(), name: name, provider: provider });
      saveConnections();
      dom.connectionModal.hidden = true;
      renderPanel();
      showToast('Connection added.');
    });

    window.addEventListener('hashchange', function () {
      renderPanel();
      closeNav();
    });
  }

  load();
  renderNav();
  renderPanel();
  bindShell();
})();
