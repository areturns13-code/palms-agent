/* Palms-agent Canvas: local conversations, composer, palette, and GitHub hand-off. */
(function () {
  'use strict';

  var STORE = {
    conversations: 'palms-agent:conversations',
    settings: 'palms-agent:canvas-settings'
  };

  var INTRO_LINES = [
    "- 👋 Hi, I'm @Palms-agent.",
    "- 🤖 I'm an AI software engineer.",
    '- 🌱 I can collaborate with human developers to write code, fix bugs, and ship features.',
    '- 🚀 Hire me now: https://github.com/areturns13-code/palms-agent.'
  ];

  var DEFAULTS = {
    repo: 'areturns13-code/palms-agent',
    branch: 'main',
    model: 'Default · thorough',
    mode: 'code',
    workspace: 'Personal Workspace',
    drawerHidden: false,
    recommendDismissed: false
  };

  var state = {
    conversations: [],
    activeId: null,
    settings: Object.assign({}, DEFAULTS),
    github: null,
    runs: {}
  };

  var gh = window.PalmsGitHub;

  var dom = {
    app: document.getElementById('app'),
    drawer: document.getElementById('drawer'),
    scrim: document.getElementById('scrim'),
    menuBtn: document.getElementById('menu-btn'),
    drawerClose: document.getElementById('drawer-close'),
    newChat: document.getElementById('new-chat'),
    openPalette: document.getElementById('open-palette'),
    conversationList: document.getElementById('conversation-list'),
    conversationEmpty: document.getElementById('conversation-empty'),
    clearConversations: document.getElementById('clear-conversations'),
    stage: document.getElementById('stage'),
    thread: document.getElementById('thread'),
    threadScroll: document.getElementById('thread-scroll'),
    messages: document.getElementById('messages'),
    mainTitle: document.getElementById('main-title'),
    stageForm: document.getElementById('stage-composer'),
    stageInput: document.getElementById('stage-input'),
    threadForm: document.getElementById('thread-form'),
    threadInput: document.getElementById('thread-input'),
    modelPill: document.getElementById('model-pill'),
    modelLabel: document.getElementById('model-label'),
    repoPill: document.getElementById('repo-pill'),
    repoLabel: document.getElementById('repo-label'),
    branchPill: document.getElementById('branch-pill'),
    branchLabel: document.getElementById('branch-label'),
    recommend: document.getElementById('recommend'),
    recommendClose: document.getElementById('recommend-close'),
    workspaceBtn: document.getElementById('workspace-btn'),
    palette: document.getElementById('palette'),
    paletteInput: document.getElementById('palette-input'),
    paletteList: document.getElementById('palette-list'),
    toast: document.getElementById('toast')
  };

  var menus = {
    'menu-model': document.getElementById('menu-model'),
    'menu-repo': document.getElementById('menu-repo'),
    'menu-branch': document.getElementById('menu-branch'),
    'menu-workspace': document.getElementById('menu-workspace'),
    'menu-attach': document.getElementById('menu-attach')
  };

  /* ---------- Storage ---------- */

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
      /* storage full or blocked — keep working in memory */
    }
  }

  function persist() {
    write(STORE.conversations, state.conversations);
    write(STORE.settings, state.settings);
  }

  /* ---------- Rendering helpers ---------- */

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function linkify(text) {
    return text.replace(/(https?:\/\/[^\s<)]+)/g, function (url) {
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>';
    });
  }

  function inline(text) {
    return text
      .split(/(`[^`]+`)/)
      .map(function (piece) {
        if (piece.length > 2 && piece.charAt(0) === '`' && piece.charAt(piece.length - 1) === '`') {
          return '<code>' + escapeHtml(piece.slice(1, -1)) + '</code>';
        }
        return linkify(escapeHtml(piece).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>'));
      })
      .join('');
  }

  function renderTextBlock(block) {
    var lines = block.split('\n').filter(function (line) {
      return line.trim().length > 0;
    });
    if (!lines.length) {
      return '';
    }
    var isList = lines.every(function (line) {
      return /^\s*(?:[-*]|\d+\.)\s+/.test(line);
    });
    if (isList) {
      var ordered = /^\s*\d+\./.test(lines[0]);
      var tag = ordered ? 'ol' : 'ul';
      var items = lines
        .map(function (line) {
          return '<li>' + inline(line.replace(/^\s*(?:[-*]|\d+\.)\s+/, '')) + '</li>';
        })
        .join('');
      return '<' + tag + '>' + items + '</' + tag + '>';
    }
    return '<p>' + lines.map(inline).join('<br />') + '</p>';
  }

  function renderMarkdown(source) {
    return String(source)
      .split(/```/)
      .map(function (chunk, index) {
        if (index % 2 === 1) {
          var code = chunk.replace(/^[a-zA-Z0-9_-]*\n/, '').replace(/\n$/, '');
          return '<pre><code>' + escapeHtml(code) + '</code></pre>';
        }
        return chunk
          .split(/\n{2,}/)
          .map(renderTextBlock)
          .join('');
      })
      .join('');
  }

  function conversationTitle(text) {
    var cleaned = String(text)
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned.length > 46 ? cleaned.slice(0, 45).trimEnd() + '…' : cleaned || 'New chat';
  }

  /* ---------- Conversation model ---------- */

  function findConversation(id) {
    return state.conversations.find(function (conv) {
      return conv.id === id;
    });
  }

  function activeConversation() {
    return findConversation(state.activeId);
  }

  function newConversation(firstMessage) {
    var conversation = {
      id: 'conv-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: conversationTitle(firstMessage || ''),
      createdAt: Date.now(),
      messages: []
    };
    state.conversations.unshift(conversation);
    state.activeId = conversation.id;
    return conversation;
  }

  function renderConversations() {
    dom.conversationList.textContent = '';
    state.conversations.forEach(function (conversation) {
      var item = document.createElement('li');
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'conversation-item' + (conversation.id === state.activeId ? ' is-active' : '');
      button.dataset.id = conversation.id;

      var dot = document.createElement('span');
      dot.className = 'conv-dot';
      dot.setAttribute('aria-hidden', 'true');

      var title = document.createElement('span');
      title.className = 'conv-title';
      title.textContent = conversation.title;

      button.appendChild(dot);
      button.appendChild(title);
      button.addEventListener('click', function () {
        state.activeId = conversation.id;
        persist();
        openThread();
        closeDrawer();
      });

      item.appendChild(button);
      dom.conversationList.appendChild(item);
    });
    dom.conversationEmpty.hidden = state.conversations.length > 0;
  }

  function messageElement(message) {
    var wrapper = document.createElement('article');
    wrapper.className = 'message message-' + message.role;

    var avatar = document.createElement('span');
    avatar.className = 'message-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = message.role === 'agent' ? '@P' : 'you';

    var body = document.createElement('div');
    body.className = 'message-body';

    var html = '';
    if (message.intro) {
      html +=
        '<div class="intro-block">' +
        INTRO_LINES.map(function (line) {
          return escapeHtml(line.replace(/^-\s*/, '')).replace(
            /(https?:\/\/[^\s]+)/,
            '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
          );
        }).join('<br />') +
        '</div>';
    }
    html += renderMarkdown(message.text);
    if (message.run) {
      html += renderRunCard(message.run);
    }
    body.innerHTML = html;

    if (message.role === 'agent') {
      var actions = document.createElement('div');
      actions.className = 'run-actions';

      var run = document.createElement('button');
      run.type = 'button';
      run.className = 'run-btn';
      run.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.35 1.09 2.92.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg> Run on GitHub';
      run.innerHTML = state.github
        ? '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.35 1.09 2.92.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg> Run @Palms-agent'
        : '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.35 1.09 2.92.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg> Open on GitHub';

      run.addEventListener('click', function () {
        handOffToGitHub();
      });
      actions.appendChild(run);

      body.appendChild(actions);
    }

    wrapper.appendChild(avatar);
    wrapper.appendChild(body);
    return wrapper;
  }

  function renderMessages() {
    var conversation = activeConversation();
    dom.messages.textContent = '';
    if (!conversation) {
      return;
    }
    conversation.messages.forEach(function (message) {
      dom.messages.appendChild(messageElement(message));
    });
    scrollThread();
  }

  function scrollThread() {
    window.requestAnimationFrame(function () {
      dom.threadScroll.scrollTop = dom.threadScroll.scrollHeight;
    });
  }

  function showTyping() {
    var wrapper = document.createElement('article');
    wrapper.className = 'message message-agent';
    wrapper.id = 'typing-indicator';

    var avatar = document.createElement('span');
    avatar.className = 'message-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = '@P';

    var body = document.createElement('div');
    body.className = 'message-body';
    body.innerHTML = '<span class="typing" aria-label="Palms-agent is typing"><span></span><span></span><span></span></span>';

    wrapper.appendChild(avatar);
    wrapper.appendChild(body);
    dom.messages.appendChild(wrapper);
    scrollThread();
  }

  function removeTyping() {
    var typing = document.getElementById('typing-indicator');
    if (typing) {
      typing.remove();
    }
  }

  /* ---------- Views ---------- */

  function openStage() {
    state.activeId = null;
    dom.stage.hidden = false;
    dom.thread.hidden = true;
    dom.mainTitle.textContent = 'New chat';
    renderConversations();
    focusComposer(dom.stageInput);
  }

  function openThread() {
    dom.stage.hidden = true;
    dom.thread.hidden = false;
    var conversation = activeConversation();
    dom.mainTitle.textContent = conversation ? conversation.title : 'New chat';
    renderMessages();
    renderConversations();
  }

  function focusComposer(input) {
    if (window.matchMedia('(min-width: 960px)').matches) {
      input.focus();
    }
  }

  /* ---------- Agent replies ---------- */

  function replyFor(conversation, prompt) {
    var isFirstAgentReply = !conversation.messages.some(function (message) {
      return message.role === 'agent';
    });
    var subject = conversationTitle(prompt);

    if (!isFirstAgentReply) {
      return {
        role: 'agent',
        text:
          'Got it — I added that to **' +
          subject +
          '**.\n\nI will keep the change scoped to this thread, re-run the verification commands, and fold the result into the same draft pull request.\n\n(Local preview — connect GitHub to dispatch the real run.)',
        ts: Date.now()
      };
    }

    var plan = [
      '1. **Scope** — read the task, the diff, and any linked issue; pin down acceptance criteria.',
      '2. **Map** — locate the relevant files, tests, and repo conventions, then write a short plan.',
      '3. **Implement** — reproduce the problem first, then make the minimal idiomatic change.',
      '4. **Verify** — run the tests, linters, and build; re-run until green.',
      '5. **Report** — summarize changes, exact commands, results, and remaining risk.'
    ].join('\n');

    var commands = ['git checkout -b palms-agent/' + slug(subject), '# edit, then run the repository test command', 'gh pr create --draft --base ' + state.settings.branch];

    return {
      role: 'agent',
      intro: true,
      text:
        "Here is how I'll handle **" +
        subject +
        '**:\n\n' +
        plan +
        '\n\n```bash\n' +
        commands.join('\n') +
        '\n```\n\nI push to a `palms-agent/…` branch and open a **draft pull request** — never to `main`. Connect GitHub under Settings → Integrations and press **Run @Palms-agent** to start the real workflow.\n\n(This plan is a local preview; nothing has run yet.)',
      ts: Date.now()
    };
  }

  function slug(text) {
    return (
      text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'task'
    );
  }

  /* ---------- Sending ---------- */

  function autosize(input) {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 200) + 'px';
  }

  function updateSendState(form) {
    var input = form.querySelector('.composer-input');
    var button = form.querySelector('.send-btn');
    button.disabled = input.value.trim().length === 0;
  }

  function send(form) {
    var input = form.querySelector('.composer-input');
    var text = input.value.trim();
    if (!text) {
      return;
    }

    var conversation = activeConversation();
    if (!conversation) {
      conversation = newConversation(text);
    } else if (conversation.messages.every(function (m) { return m.role !== 'user'; })) {
      conversation.title = conversationTitle(text);
    }

    conversation.messages.push({ role: 'user', text: text, ts: Date.now() });
    input.value = '';
    autosize(input);
    updateSendState(form);
    persist();
    openThread();
    showTyping();

    if (state.github) {
      window.setTimeout(function () {
        removeTyping();
        runTask(text);
        renderConversations();
      }, 320);
      return;
    }

    window.setTimeout(function () {
      removeTyping();
      conversation.messages.push(replyFor(conversation, text));
      persist();
      renderMessages();
      renderConversations();
      if (conversation.id !== state.activeId) {
        return;
      }
      dom.threadInput.focus();
    }, 620);
  }

  function handOffToGitHub() {
    var conversation = activeConversation();
    var users = conversation
      ? conversation.messages.filter(function (message) {
          return message.role === 'user';
        })
      : [];
    var task = users.length ? users[0].text : '';
    if (!task) {
      showToast('Start a conversation first, then run it on GitHub.');
      return;
    }

    if (state.github) {
      runTask(task);
      return;
    }

    var followUps = users
      .slice(1)
      .map(function (message, index) {
        return index + 1 + '. ' + message.text;
      })
      .join('\n');

    var body = [
      '### Task',
      '',
      task,
      '',
      followUps ? '### Follow-ups\n\n' + followUps + '\n' : '',
      '### Context',
      '',
      '- Repository: `' + state.settings.repo + '`',
      '- Base branch: `' + state.settings.branch + '`',
      '- Effort: `' + (EFFORT[state.settings.model] || 'high') + '`',
      '- Requested agent: `@Palms-agent`',
      '',
      '---',
      '',
      'Filed from the Palms-agent Canvas. Expected output: a draft pull request on a `palms-agent/…` branch.'
    ]
      .filter(Boolean)
      .join('\n');

    var params = new URLSearchParams({
      title: '[Palms-agent] ' + (conversation ? conversation.title : conversationTitle(task)),
      body: body,
      labels: 'palms-agent'
    });
    var url = 'https://github.com/' + state.settings.repo + '/issues/new?' + params.toString();

    var link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('Opened a pre-filled palms-agent issue on GitHub.');
  }

  function startDictation(button) {
    var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      showToast('Dictation needs Chrome, Edge, or Safari.');
      return;
    }
    var form = button.closest('form');
    var input = form && form.querySelector('.composer-input');
    if (!input) {
      return;
    }
    var recognition = new Recognition();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = true;
    recognition.continuous = false;
    var base = input.value.trim();

    button.classList.add('is-listening');
    recognition.onresult = function (event) {
      var text = '';
      for (var i = event.resultIndex; i < event.results.length; i += 1) {
        text += event.results[i][0].transcript;
      }
      input.value = (base ? base + ' ' : '') + text.trim();
      autosize(input);
      updateSendState(form);
    };
    recognition.onerror = function () {
      button.classList.remove('is-listening');
      showToast('Dictation stopped.');
    };
    recognition.onend = function () {
      button.classList.remove('is-listening');
    };
    recognition.start();
    showToast('Listening…');
  }

  /* ---------- Real runs on GitHub ---------- */

  function renderRunCard(run) {
    var state_ = run.conclusion || run.status || 'dispatching';
    var labels = {
      dispatching: 'dispatching',
      queued: 'queued',
      in_progress: 'running',
      requested: 'queued',
      waiting: 'waiting',
      completed: run.conclusion || 'done',
      success: 'success',
      failure: 'failed',
      cancelled: 'cancelled'
    };
    var label = labels[state_] || state_;
    var title = run.number ? 'Run #' + run.number : 'Palms-agent run';
    var links = '';
    if (run.url) {
      links += '<a href="' + run.url + '" target="_blank" rel="noopener noreferrer">View run ↗</a>';
    }
    if (run.prUrl) {
      links += '<a href="' + run.prUrl + '" target="_blank" rel="noopener noreferrer">Draft PR ↗</a>';
    }
    return (
      '<div class="run-card" data-state="' + escapeHtml(state_) + '">' +
      '<div class="run-head"><span class="run-dot" aria-hidden="true"></span>' +
      '<span class="run-title">' + escapeHtml(title) + '</span>' +
      '<span class="run-state">' + escapeHtml(label) + '</span></div>' +
      (run.branch ? '<p class="run-sub">' + escapeHtml(run.branch) + '</p>' : '') +
      (run.error ? '<p class="run-error">' + escapeHtml(run.error) + '</p>' : '') +
      (links ? '<div class="run-links">' + links + '</div>' : '') +
      '</div>'
    );
  }

  function runMessage(message) {
    persist();
    if (message.conversationId && message.conversationId !== state.activeId) {
      renderConversations();
      return;
    }
    renderMessages();
    syncGithubState();
  }

  function failRun(message, error) {
    message.run.status = 'completed';
    message.run.conclusion = 'failure';
    message.run.error = (error && error.message) || 'GitHub rejected the request.';
    message.text = 'I could not start the run.';
    runMessage(message);
  }

  function watchRun(message, runId) {
    var repo = state.settings.repo;
    var polls = 0;
    state.runs[message.id] = window.setInterval(function () {
      polls += 1;
      gh.run(repo, runId)
        .then(function (data) {
          message.run.id = data.id;
          message.run.number = data.run_number;
          message.run.status = data.status;
          message.run.conclusion = data.conclusion;
          message.run.url = data.html_url;
          message.run.branch = 'branch palms-agent/run-' + data.id;
          if (data.status === 'completed') {
            window.clearInterval(state.runs[message.id]);
            delete state.runs[message.id];
            finishRun(message, runId);
          }
          runMessage(message);
        })
        .catch(function (error) {
          window.clearInterval(state.runs[message.id]);
          delete state.runs[message.id];
          failRun(message, error);
        });
      if (polls > 120) {
        window.clearInterval(state.runs[message.id]);
        delete state.runs[message.id];
        message.run.error = 'Still running. Open the run on GitHub for the latest state.';
        runMessage(message);
      }
    }, 6000);
  }

  function finishRun(message, runId) {
    var repo = state.settings.repo;
    gh.pullsForBranch(repo, 'palms-agent/run-' + runId)
      .then(function (pulls) {
        if (pulls.length) {
          message.run.prUrl = pulls[0].html_url;
          message.run.prNumber = pulls[0].number;
        }
        return gh.jobs(repo, runId);
      })
      .then(function (jobs) {
        var failed = jobs.filter(function (job) {
          return job.conclusion === 'failure';
        });
        if (message.run.conclusion === 'success') {
          message.text = message.run.prUrl
            ? 'Run finished and opened a **draft pull request**. Review it, then mark it ready when you are happy.'
            : 'Run finished without file changes, so there is no pull request to open.';
        } else if (message.run.conclusion === 'cancelled') {
          message.text = 'The run was cancelled before it finished.';
        } else {
          message.text =
            'The run failed' +
            (failed.length ? ' in **' + failed[0].name + '**' : '') +
            '. Open the run for the full log and fix the first error it reports.';
        }
        runMessage(message);
      })
      .catch(function () {
        runMessage(message);
      });
  }

  function pollForRun(message, sinceIso, attempt) {
    gh.recentRuns(state.settings.repo, sinceIso)
      .then(function (runs) {
        if (runs.length) {
          var run = runs[0];
          message.run.id = run.id;
          message.run.number = run.run_number;
          message.run.status = run.status;
          message.run.conclusion = run.conclusion;
          message.run.url = run.html_url;
          message.run.branch = 'branch palms-agent/run-' + run.id;
          message.text = 'Dispatched to **' + state.settings.repo + '**. GitHub is queuing the job.';
          runMessage(message);
          watchRun(message, run.id);
          return;
        }
        if (attempt >= 15) {
          message.run.error = 'No run appeared. Check that the workflow is enabled on ' + state.settings.branch + '.';
          message.run.status = 'completed';
          message.run.conclusion = 'failure';
          runMessage(message);
          return;
        }
        window.setTimeout(function () {
          pollForRun(message, sinceIso, attempt + 1);
        }, 4000);
      })
      .catch(function (error) {
        failRun(message, error);
      });
  }

  function runTask(task) {
    var conversation = activeConversation();
    if (!conversation) {
      showToast('Start a conversation first.');
      return;
    }
    if (!state.github) {
      handOffToGitHub();
      return;
    }
    var message = {
      id: 'run-' + Date.now(),
      role: 'agent',
      text: 'Dispatching this to the real agent on **' + state.settings.repo + '**…',
      ts: Date.now(),
      run: { status: 'dispatching' }
    };
    conversation.messages.push(message);
    runMessage(message);
    var sinceIso = new Date().toISOString();
    gh.dispatch(state.settings.repo, state.settings.branch, task)
      .catch(function (error) {
        if (error && error.status === 404) {
          error.message = 'Workflow not found. Enable Actions and make sure palms-agent.yml is on ' + state.settings.branch + '.';
        }
        if (error && error.status === 403) {
          error.message = 'Token lacks Actions write access for ' + state.settings.repo + '.';
        }
        failRun(message, error);
        throw error;
      })
      .then(function () {
        pollForRun(message, sinceIso, 0);
      })
      .catch(function () {
        /* handled in failRun */
      });
  }

  function syncGithubState() {
    var label = document.getElementById('github-state-label');
    var chip = document.getElementById('github-state');
    if (!label || !chip) {
      return;
    }
    var note = document.getElementById('thread-note');
    if (state.github) {
      label.textContent = '@' + state.github.login;
      chip.classList.add('is-connected');
      chip.title = 'Connected to ' + state.settings.repo;
      if (note) {
        note.textContent = 'Connected to ' + state.settings.repo + '. Sending dispatches the real workflow and reports its status.';
      }
    } else {
      label.textContent = 'local preview';
      chip.classList.remove('is-connected');
      chip.title = 'Connect GitHub to run the real agent';
      if (note) {
        note.innerHTML = 'Local preview. <a href="settings.html#integrations">Connect GitHub</a> to dispatch the real workflow.';
      }
    }
  }

  /* ---------- Menus ---------- */

  var openMenu = { element: null, anchor: null };

  function closeMenus() {
    Object.keys(menus).forEach(function (key) {
      menus[key].hidden = true;
    });
    if (openMenu.anchor) {
      openMenu.anchor.setAttribute('aria-expanded', 'false');
    }
    openMenu.element = null;
    openMenu.anchor = null;
  }

  function toggleMenu(menu, anchor) {
    var isOpen = openMenu.element === menu;
    closeMenus();
    if (isOpen) {
      return;
    }
    menu.hidden = false;
    var rect = anchor.getBoundingClientRect();
    var width = menu.offsetWidth;
    var height = menu.offsetHeight;
    var left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    var top = rect.bottom + 6;
    if (top + height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - height - 6);
    }
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    openMenu.element = menu;
    openMenu.anchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
  }

  function bindMenu(anchor, menuId) {
    anchor.addEventListener('click', function (event) {
      event.stopPropagation();
      toggleMenu(menus[menuId], anchor);
    });
  }

  /* ---------- Toast ---------- */

  var toastTimer = null;

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      dom.toast.hidden = true;
    }, 3200);
  }

  /* ---------- Drawer ---------- */

  function isDesktop() {
    return window.matchMedia('(min-width: 960px)').matches;
  }

  function closeDrawer() {
    document.body.classList.remove('drawer-mobile-open');
    dom.scrim.hidden = true;
    dom.menuBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleDrawer() {
    if (isDesktop()) {
      var hidden = !document.body.classList.contains('drawer-hidden');
      document.body.classList.toggle('drawer-hidden', hidden);
      state.settings.drawerHidden = hidden;
      persist();
      dom.menuBtn.setAttribute('aria-expanded', String(!hidden));
      return;
    }
    var willOpen = !document.body.classList.contains('drawer-mobile-open');
    document.body.classList.toggle('drawer-mobile-open', willOpen);
    dom.scrim.hidden = !willOpen;
    dom.menuBtn.setAttribute('aria-expanded', String(willOpen));
  }

  /* ---------- Command palette ---------- */

  var paletteIndex = 0;
  var visibleCommands = [];

  function commands() {
    return [
      { label: 'New chat', hint: 'start fresh', run: openStage },
      { label: 'Run on GitHub', hint: 'open a palms-agent issue', run: handOffToGitHub },
      { label: 'Switch to Code mode', hint: 'implement or fix', run: function () { setMode('code'); openStage(); } },
      { label: 'Switch to Automate mode', hint: 'scheduled work', run: function () { setMode('automate'); openStage(); } },
      { label: 'Insert bug template', hint: 'scaffold a report', run: fillBugTemplate },
      { label: 'Toggle sidebar', hint: 'more room', run: toggleDrawer },
      { label: 'Open settings', hint: 'profiles and connections', run: openSettings },
      { label: 'Clear conversations', hint: 'wipe local history', run: clearConversations },
      {
        label: 'Open repository',
        hint: 'github.com',
        run: function () {
          window.open('https://github.com/areturns13-code/palms-agent', '_blank', 'noopener');
        }
      },
      {
        label: 'Open issue form',
        hint: 'github.com',
        run: function () {
          window.open('https://github.com/areturns13-code/palms-agent/issues/new/choose', '_blank', 'noopener');
        }
      }
    ];
  }

  function renderPalette(query) {
    var needle = (query || '').toLowerCase();
    visibleCommands = commands().filter(function (command) {
      return !needle || (command.label + ' ' + command.hint).toLowerCase().indexOf(needle) !== -1;
    });
    paletteIndex = 0;
    dom.paletteList.textContent = '';

    if (!visibleCommands.length) {
      var empty = document.createElement('li');
      empty.className = 'palette-empty';
      empty.textContent = 'No commands match that search.';
      dom.paletteList.appendChild(empty);
      return;
    }

    visibleCommands.forEach(function (command, index) {
      var item = document.createElement('li');
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'palette-item' + (index === 0 ? ' is-highlighted' : '');
      button.innerHTML =
        '<span>' + escapeHtml(command.label) + '</span><span class="menu-note">' + escapeHtml(command.hint) + '</span>';
      button.addEventListener('click', function () {
        closePalette();
        command.run();
      });
      button.addEventListener('mouseenter', function () {
        paletteIndex = index;
        highlightPalette();
      });
      item.appendChild(button);
      dom.paletteList.appendChild(item);
    });
  }

  function highlightPalette() {
    var items = dom.paletteList.querySelectorAll('.palette-item');
    items.forEach(function (item, index) {
      item.classList.toggle('is-highlighted', index === paletteIndex);
    });
    if (items[paletteIndex]) {
      items[paletteIndex].scrollIntoView({ block: 'nearest' });
    }
  }

  function openPalette() {
    closeMenus();
    dom.palette.hidden = false;
    dom.paletteInput.value = '';
    renderPalette('');
    dom.paletteInput.focus();
  }

  function closePalette() {
    dom.palette.hidden = true;
    dom.paletteInput.value = '';
  }

  function runPaletteSelection() {
    var command = visibleCommands[paletteIndex];
    if (!command) {
      return;
    }
    closePalette();
    command.run();
  }

  /* ---------- Actions ---------- */

  function setMode(mode) {
    state.settings.mode = mode;
    persist();
    document.querySelectorAll('.seg').forEach(function (seg) {
      var active = seg.dataset.mode === mode;
      seg.classList.toggle('is-active', active);
      seg.setAttribute('aria-selected', String(active));
    });
    dom.stageInput.placeholder = mode === 'automate' ? 'Describe the workflow to automate…' : 'What do you want to build?';
    showToast(
      mode === 'automate'
        ? 'Automate mode: describe a recurring workflow, then run it on GitHub as a scheduled action.'
        : 'Code mode: describe a bug, feature, or review.'
    );
  }

  function fillBugTemplate() {
    openStage();
    dom.stageInput.value = [
      'Task type: Bug fix',
      '',
      "What's broken:",
      '',
      '',
      'Steps to reproduce:',
      '1. ',
      '2. ',
      '',
      'Expected behavior:',
      '',
      '',
      'Relevant files:'
    ].join('\n');
    autosize(dom.stageInput);
    updateSendState(dom.stageForm);
    dom.stageInput.focus();
    showToast('Bug template inserted — fill in the details.');
  }

  function openSettings() {
    window.location.href = 'settings.html';
  }

  function clearConversations() {
    if (!state.conversations.length) {
      showToast('No conversations to clear.');
      return;
    }
    if (!window.confirm('Delete all local conversations? This only affects this browser.')) {
      return;
    }
    state.conversations = [];
    state.activeId = null;
    persist();
    renderConversations();
    openStage();
    showToast('Local conversations cleared.');
  }

  /* ---------- Wiring ---------- */

  var LEGACY_MODELS = {
    'AP Default · High': 'Default · thorough',
    'AP Default · Medium': 'Default · standard',
    'AP Default · Low': 'Default · quick'
  };

  var EFFORT = {
    'Default · thorough': 'high',
    'Default · standard': 'medium',
    'Default · quick': 'low'
  };

  function initSettings() {
    var stored = read(STORE.settings, {});
    state.settings = Object.assign({}, DEFAULTS, stored || {});
    var settings = state.settings;
    if (LEGACY_MODELS[settings.model]) {
      settings.model = LEGACY_MODELS[settings.model];
    }

    state.github = gh ? gh.load() : null;
    syncGithubState();

    dom.modelLabel.textContent = settings.model;
    dom.repoLabel.textContent = settings.repo;
    dom.branchLabel.textContent = settings.branch;
    document.querySelector('.workspace-name').textContent = settings.workspace;
    dom.recommend.hidden = Boolean(settings.recommendDismissed);
    document.body.classList.toggle('drawer-hidden', Boolean(settings.drawerHidden));
    dom.menuBtn.setAttribute('aria-expanded', String(!settings.drawerHidden));
    setModeSilent(settings.mode);
  }

  function setModeSilent(mode) {
    document.querySelectorAll('.seg').forEach(function (seg) {
      var active = seg.dataset.mode === mode;
      seg.classList.toggle('is-active', active);
      seg.setAttribute('aria-selected', String(active));
    });
    dom.stageInput.placeholder = mode === 'automate' ? 'Describe the workflow to automate…' : 'What do you want to build?';
  }

  function selectMenuItem(group, attribute, value) {
    document.querySelectorAll('[' + attribute + ']').forEach(function (item) {
      if (item.closest('.menu')) {
        item.classList.toggle('is-selected', item.getAttribute(attribute) === value);
      }
    });
  }

  function init() {
    state.conversations = read(STORE.conversations, []) || [];
    if (!Array.isArray(state.conversations)) {
      state.conversations = [];
    }
    initSettings();
    renderConversations();
    openStage();

    document.querySelectorAll('[data-composer]').forEach(function (form) {
      var input = form.querySelector('.composer-input');
      input.addEventListener('input', function () {
        autosize(input);
        updateSendState(form);
      });
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          send(form);
        }
      });
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        send(form);
      });
      updateSendState(form);
    });

    dom.menuBtn.addEventListener('click', toggleDrawer);
    dom.drawerClose.addEventListener('click', toggleDrawer);
    dom.scrim.addEventListener('click', closeDrawer);
    dom.newChat.addEventListener('click', function () {
      openStage();
      closeDrawer();
    });
    dom.openPalette.addEventListener('click', openPalette);
    dom.clearConversations.addEventListener('click', clearConversations);
    dom.recommendClose.addEventListener('click', function () {
      dom.recommend.hidden = true;
      state.settings.recommendDismissed = true;
      persist();
    });

    document.querySelectorAll('.chip[data-template]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        dom.stageInput.value = chip.dataset.template;
        autosize(dom.stageInput);
        updateSendState(dom.stageForm);
        dom.stageInput.focus();
        showToast('Template loaded into the composer.');
      });
    });

    document.querySelectorAll('.seg').forEach(function (seg) {
      seg.addEventListener('click', function () {
        setMode(seg.dataset.mode);
      });
    });

    document.querySelectorAll('[data-action]').forEach(function (button) {
      button.addEventListener('click', function (event) {
        var action = button.dataset.action;
        if (action === 'home' || action === 'new-chat') {
          openStage();
          closeDrawer();
        } else if (action === 'customize') {
          openSettings();
          closeDrawer();
        } else if (action === 'automate') {
          setMode('automate');
          openStage();
          closeDrawer();
        } else if (action === 'attach') {
          event.stopPropagation();
          toggleMenu(menus['menu-attach'], button);
        } else if (action === 'mic') {
          startDictation(button);
        } else if (action === 'model-static') {
          window.location.href = 'settings.html#language-model';
        } else if (action === 'fill-template') {
          closeMenus();
          fillBugTemplate();
        }
      });
    });

    bindMenu(dom.modelPill, 'menu-model');
    bindMenu(dom.repoPill, 'menu-repo');
    bindMenu(dom.branchPill, 'menu-branch');
    bindMenu(dom.workspaceBtn, 'menu-workspace');

    menus['menu-model'].addEventListener('click', function (event) {
      var item = event.target.closest('[data-model]');
      if (!item) {
        return;
      }
      state.settings.model = item.dataset.model;
      dom.modelLabel.textContent = state.settings.model;
      selectMenuItem('model', 'data-model', state.settings.model);
      persist();
      closeMenus();
    });

    menus['menu-repo'].addEventListener('click', function (event) {
      var item = event.target.closest('[data-repo]');
      if (!item) {
        return;
      }
      state.settings.repo = item.dataset.repo;
      dom.repoLabel.textContent = state.settings.repo;
      selectMenuItem('repo', 'data-repo', state.settings.repo);
      persist();
      closeMenus();
    });

    menus['menu-branch'].addEventListener('click', function (event) {
      var item = event.target.closest('[data-branch]');
      if (!item) {
        return;
      }
      state.settings.branch = item.dataset.branch;
      dom.branchLabel.textContent = state.settings.branch;
      selectMenuItem('branch', 'data-branch', state.settings.branch);
      persist();
      closeMenus();
    });

    menus['menu-workspace'].addEventListener('click', function (event) {
      var item = event.target.closest('[data-workspace]');
      if (!item) {
        return;
      }
      state.settings.workspace = item.dataset.workspace;
      document.querySelector('.workspace-name').textContent = state.settings.workspace;
      selectMenuItem('workspace', 'data-workspace', state.settings.workspace);
      persist();
      closeMenus();
    });

    dom.paletteInput.addEventListener('input', function () {
      renderPalette(dom.paletteInput.value);
    });
    dom.paletteInput.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        paletteIndex = Math.min(paletteIndex + 1, visibleCommands.length - 1);
        highlightPalette();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        paletteIndex = Math.max(paletteIndex - 1, 0);
        highlightPalette();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        runPaletteSelection();
      } else if (event.key === 'Escape') {
        closePalette();
      }
    });
    dom.palette.addEventListener('click', function (event) {
      if (event.target === dom.palette) {
        closePalette();
      }
    });

    document.addEventListener('keydown', function (event) {
      var metaK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      if (metaK) {
        event.preventDefault();
        if (dom.palette.hidden) {
          openPalette();
        } else {
          closePalette();
        }
      } else if (event.key === 'Escape') {
        if (!dom.palette.hidden) {
          closePalette();
        } else {
          closeMenus();
          closeDrawer();
        }
      }
    });

    document.addEventListener('click', function (event) {
      if (!event.target.closest('.menu') && !event.target.closest('[aria-haspopup="menu"]')) {
        closeMenus();
      }
    });

    window.addEventListener('resize', function () {
      if (isDesktop()) {
        document.body.classList.remove('drawer-mobile-open');
        dom.scrim.hidden = true;
      }
    });
  }

  init();
})();
