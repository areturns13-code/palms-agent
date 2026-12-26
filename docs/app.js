/* GitHub App manifest flow: create the app, then show its credentials once. */
(function () {
  'use strict';

  var STATE_KEY = 'palms-agent:app-state';
  var SITE_URL = 'https://areturns13-code.github.io/palms-agent/';
  var REPO = 'areturns13-code/palms-agent';

  function manifest(hookUrl) {
    var value = {
      name: 'Palms-agent',
      description: 'Runs @Palms-agent on labeled issues and @Palms-agent comments by dispatching the palms-agent workflow.',
      url: SITE_URL,
      redirect_url: SITE_URL + 'app.html',
      public: false,
      default_permissions: {
        actions: 'write',
        contents: 'read',
        issues: 'read',
        metadata: 'read',
        pull_requests: 'read'
      },
      default_events: ['issues', 'issue_comment']
    };
    if (hookUrl) {
      value.hook_attributes = { url: hookUrl, active: true };
    } else {
      value.hook_attributes = { url: SITE_URL + 'app.html', active: false };
    }
    return value;
  }

  function nonce() {
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function (b) {
      return b.toString(16).padStart(2, '0');
    }).join('');
  }

  function el(id) {
    return document.getElementById(id);
  }

  function show(section) {
    ['intro', 'result', 'error'].forEach(function (id) {
      el(id).hidden = id !== section;
    });
  }

  function fail(message) {
    el('error-text').textContent = message;
    show('error');
  }

  function copy(text, button) {
    navigator.clipboard.writeText(text).then(function () {
      var label = button.textContent;
      button.textContent = 'Copied';
      window.setTimeout(function () {
        button.textContent = label;
      }, 1500);
    });
  }

  function render(credentials) {
    el('app-id').textContent = credentials.id;
    el('app-slug').textContent = credentials.slug;
    el('private-key').textContent = credentials.pem;
    el('webhook-secret').textContent = credentials.webhook_secret || '(none issued)';
    el('install-link').href = 'https://github.com/apps/' + credentials.slug + '/installations/new';
    el('settings-link').href = 'https://github.com/settings/apps/' + credentials.slug;
    el('secrets-link').href = 'https://github.com/' + REPO + '/settings/secrets/actions';
    el('created-badge').textContent = 'live';

    el('copy-key').addEventListener('click', function () {
      copy(credentials.pem, el('copy-key'));
    });
    el('copy-secret').addEventListener('click', function () {
      copy(credentials.webhook_secret || '', el('copy-secret'));
    });
    el('download-key').addEventListener('click', function () {
      var blob = new Blob([credentials.pem], { type: 'application/x-pem-file' });
      var link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = credentials.slug + '.private-key.pem';
      link.click();
      URL.revokeObjectURL(link.href);
    });

    show('result');
  }

  function exchange(code) {
    return fetch('https://api.github.com/app-manifests/' + encodeURIComponent(code) + '/conversions', {
      method: 'POST',
      headers: { Accept: 'application/vnd.github+json' }
    }).then(function (response) {
      return response.json().then(function (data) {
        if (!response.ok) {
          throw new Error((data && data.message) || 'GitHub returned ' + response.status + '.');
        }
        return data;
      });
    });
  }

  function init() {
    var params = new URLSearchParams(window.location.search);
    var code = params.get('code');
    if (code) {
      var expected = window.sessionStorage.getItem(STATE_KEY);
      var state = params.get('state');
      window.history.replaceState({}, '', 'app.html');
      if (expected && state && expected !== state) {
        fail('The state value did not match. Start again from this page.');
        return;
      }
      el('created-badge').textContent = 'creating';
      show('result');
      exchange(code)
        .then(function (credentials) {
          window.sessionStorage.removeItem(STATE_KEY);
          render(credentials);
        })
        .catch(function (error) {
          fail('GitHub rejected the manifest code: ' + error.message);
        });
      return;
    }

    var state = nonce();
    window.sessionStorage.setItem(STATE_KEY, state);
    var form = el('manifest-form');
    form.action = 'https://github.com/settings/apps/new?state=' + state;
    el('manifest-field').value = JSON.stringify(manifest(''));
    el('hook-url').addEventListener('input', function () {
      el('manifest-field').value = JSON.stringify(manifest(el('hook-url').value.trim()));
    });
    form.addEventListener('submit', function () {
      el('create-btn').disabled = true;
      el('create-btn').textContent = 'Redirecting to GitHub…';
    });
  }

  init();
})();
