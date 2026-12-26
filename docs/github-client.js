/* Minimal GitHub REST client shared by the canvas and the settings page. */
(function () {
  'use strict';

  var API = 'https://api.github.com';
  var SESSION_KEY = 'palms-agent:github-session';
  var DEVICE_KEY = 'palms-agent:github-device';
  var WORKFLOW_FILE = 'palms-agent.yml';

  function parse(raw) {
    if (!raw) {
      return null;
    }
    try {
      var value = JSON.parse(raw);
      return value && value.token ? value : null;
    } catch (error) {
      return null;
    }
  }

  function load() {
    return parse(window.sessionStorage.getItem(SESSION_KEY)) || parse(window.localStorage.getItem(DEVICE_KEY));
  }

  function save(connection, remember) {
    var payload = JSON.stringify(connection);
    if (remember) {
      window.localStorage.setItem(DEVICE_KEY, payload);
      window.sessionStorage.removeItem(SESSION_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_KEY, payload);
      window.localStorage.removeItem(DEVICE_KEY);
    }
  }

  function disconnect() {
    window.sessionStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem(DEVICE_KEY);
  }

  function isRemembered() {
    return Boolean(parse(window.localStorage.getItem(DEVICE_KEY)));
  }

  function request(path, options) {
    var connection = load();
    if (!connection) {
      return Promise.reject({ status: 401, message: 'Connect a GitHub token first.' });
    }
    var settings = options || {};
    return fetch(API + path, {
      method: settings.method || 'GET',
      headers: Object.assign(
        {
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + connection.token,
          'X-GitHub-Api-Version': '2022-11-28'
        },
        settings.body ? { 'Content-Type': 'application/json' } : {}
      ),
      body: settings.body ? JSON.stringify(settings.body) : undefined
    }).then(function (response) {
      if (response.status === 204) {
        return { data: null, response: response };
      }
      return response.json().then(function (data) {
        if (!response.ok) {
          return Promise.reject({
            status: response.status,
            message: (data && data.message) || 'GitHub returned ' + response.status + '.',
            data: data
          });
        }
        return { data: data, response: response };
      });
    });
  }

  function connect(token, remember) {
    var trimmed = String(token || '').trim();
    if (!trimmed) {
      return Promise.reject({ status: 400, message: 'Paste a token first.' });
    }
    var previous = load();
    save({ token: trimmed, login: '' }, Boolean(remember));
    return request('/user')
      .then(function (result) {
        var login = result.data && result.data.login;
        if (!login) {
          return Promise.reject({ status: 401, message: 'That token does not identify a GitHub user.' });
        }
        var connection = {
          token: trimmed,
          login: login,
          name: (result.data && result.data.name) || login,
          scopes: result.response.headers.get('x-oauth-scopes') || ''
        };
        save(connection, Boolean(remember));
        return connection;
      })
      .catch(function (error) {
        if (previous) {
          save(previous, isRemembered());
        } else {
          disconnect();
        }
        return Promise.reject(error);
      });
  }

  function repoInfo(repo) {
    return request('/repos/' + repo).then(function (result) {
      return {
        fullName: result.data.full_name,
        defaultBranch: result.data.default_branch,
        permissions: result.data.permissions || {}
      };
    });
  }

  function dispatch(repo, ref, task) {
    return request('/repos/' + repo + '/actions/workflows/' + WORKFLOW_FILE + '/dispatches', {
      method: 'POST',
      body: { ref: ref || 'main', inputs: { task: task } }
    });
  }

  function recentRuns(repo, sinceIso) {
    return request('/repos/' + repo + '/actions/runs?event=workflow_dispatch&per_page=20').then(function (result) {
      var runs = (result.data && result.data.workflow_runs) || [];
      var since = sinceIso ? Date.parse(sinceIso) : 0;
      return runs
        .filter(function (run) {
          return !since || Date.parse(run.created_at) >= since - 15000;
        })
        .sort(function (a, b) {
          return Date.parse(b.created_at) - Date.parse(a.created_at);
        });
    });
  }

  function run(repo, runId) {
    return request('/repos/' + repo + '/actions/runs/' + runId).then(function (result) {
      return result.data;
    });
  }

  function jobs(repo, runId) {
    return request('/repos/' + repo + '/actions/runs/' + runId + '/jobs').then(function (result) {
      return (result.data && result.data.jobs) || [];
    });
  }

  function pullsForBranch(repo, branch) {
    var owner = repo.split('/')[0];
    return request('/repos/' + repo + '/pulls?state=open&head=' + encodeURIComponent(owner + ':' + branch)).then(function (result) {
      return result.data || [];
    });
  }

  window.PalmsGitHub = {
    load: load,
    save: save,
    connect: connect,
    disconnect: disconnect,
    isRemembered: isRemembered,
    repoInfo: repoInfo,
    dispatch: dispatch,
    recentRuns: recentRuns,
    run: run,
    jobs: jobs,
    pullsForBranch: pullsForBranch
  };
})();
