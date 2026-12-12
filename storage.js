/* ==========================================================================
   storage.js — 数据层
   封装 GitHub Gist 读写、GitHub Token 管理、本地缓存。
   页面其它部分不直接碰 GitHub API，全部经过这里。
   注意：Token 只存浏览器 localStorage，任何地方都不打印、不写进源码。
   ========================================================================== */
(function () {
  'use strict';

  window.PH = window.PH || {};

  /* ====== 配置区：部署前改这两项 ====== */
  var CONFIG = {
    // Gist 地址最后一段。例：https://gist.github.com/you/a1b2c3d4e5 里的 a1b2c3d4e5
    GIST_ID: 'bb319e9ee56be9f94eb2a6a0d3c24ebf',
    // Gist 所属的 GitHub 用户名：API 读不到时改走 raw CDN 需要它
    GIST_USER: 'hzeze',
    // 编辑模式的 URL 令牌：自己定一串够长的随机字符，访问 index.html?edit=它 才能进编辑
    EDIT_TOKEN: 'EDITMYPAGE',
    // Gist 里的数据文件名，一般不用动
    DATA_FILE: 'data.json'
  };

  var API_BASE = 'https://api.github.com/gists/';
  var RAW_BASE = 'https://gist.githubusercontent.com/';
  var KEY_TOKEN = 'gh_token';  // GitHub Token（写凭证），只存在你自己浏览器里
  var KEY_CACHE = 'ph_cache';  // 云端数据的本地备份，断网时兜底
  var REPO_URL = 'https://github.com/hzeze/personal-homepage';

  /* 首次使用前的默认数据（配好 Gist 并保存一次后就被云端数据取代） */
  var DEFAULT_DATA = {
    name: '贺贺',
    bio: '软件工程师，在无锡。做 MES 与 EAP，也在探索 AI 工程化落地。',
    avatar: 'avatar.jpg',
    links: [
      { name: 'GitHub', url: 'https://github.com/hzeze' },
      // 抖音主页链接待补：拿到 https://www.douyin.com/user/... 后填进 url
      { name: '抖音', url: '' },
      { name: '电子邮件', url: 'mailto:1150449493@qq.com' }
    ],
    timeline: [
      {
        time: '2026.05 — 至今',
        title: '软件工程师',
        org: '某半导体公司',
        note: '负责 EAP 系统的对接、导入、开发维护与培训，让设备数据真正接进产线系统。'
      },
      {
        time: '2023.08 — 2026.02',
        title: 'MES 工程师',
        org: '某 MES 软件公司',
        note: '驻场交付：需求调研、方案设计、技术评审、功能开发、培训咨询，兼做报表开发。先后负责多个 MES 项目的全流程交付。'
      }
    ],
    works: [
      {
        name: '本站',
        desc: '纯 HTML / CSS / JS，内容存在 Gist 里，改字不用重新部署。',
        url: REPO_URL
      }
    ],
    sections: [
      {
        title: '关于我',
        content: '从 MES 到 EAP，一直在制造现场写系统。\n做过三年乙方，常年驻场，习惯把产线上的问题先问清楚再动手；现在在甲方，离设备更近，也更清楚一套系统真正难的是上线之后。'
      },
      {
        title: '最近在忙',
        content: '白天对接 EAP，晚上折腾 AI：LangChain、LangGraph、AgentScope 都在小项目里跑过，目标是把 LLM 接进真实的产线系统，而不是只做一个聊天框。\n笔记也在整理，打算做成一个 AI 知识账号。'
      },
      {
        title: '可以找我聊',
        content: 'MES / EAP 的落地经验、Web 开发、AI 工程化，或者你也想让 AI 落进传统行业。\n邮件最稳，看到都会回。'
      }
    ]
  };

  /* 把外部 JSON（Gist 读到的 / 导入的）整理成安全结构；结构不对就抛错 */
  function normalizeData(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('数据格式不对：根节点必须是一个对象');
    }
    var str = function (v) { return typeof v === 'string' ? v : ''; };
    var data = {
      name: str(raw.name).slice(0, 80),
      bio: str(raw.bio).slice(0, 300),
      avatar: str(raw.avatar),
      links: [],
      timeline: [],
      works: [],
      sections: []
    };
    if (Array.isArray(raw.links)) {
      raw.links.forEach(function (l) {
        if (l && typeof l === 'object') {
          data.links.push({ name: str(l.name).slice(0, 60), url: str(l.url).slice(0, 500) });
        }
      });
    }
    /* 履历：老数据没有这个字段，缺省为空数组，不影响渲染 */
    if (Array.isArray(raw.timeline)) {
      raw.timeline.forEach(function (t) {
        if (t && typeof t === 'object') {
          data.timeline.push({
            time: str(t.time).slice(0, 40),
            title: str(t.title).slice(0, 80),
            org: str(t.org).slice(0, 80),
            note: str(t.note).slice(0, 200)
          });
        }
      });
    }
    if (Array.isArray(raw.works)) {
      raw.works.forEach(function (w) {
        if (w && typeof w === 'object') {
          // 兼容 Gist 和本地缓存里的旧主页链接，保留之后手动设置的其他地址。
          var url = str(w.url).slice(0, 500);
          if (w.name === '本站' && url === 'https://hzeze.github.io/personal-homepage/index.html') {
            url = REPO_URL;
          }
          data.works.push({
            name: str(w.name).slice(0, 80),
            desc: str(w.desc).slice(0, 200),
            url: url
          });
        }
      });
    }
    if (Array.isArray(raw.sections)) {
      raw.sections.forEach(function (s) {
        if (s && typeof s === 'object') {
          data.sections.push({ title: str(s.title).slice(0, 80), content: str(s.content).slice(0, 20000) });
        }
      });
    }
    return data;
  }

  /* HTTP 状态码 → 中文原因 */
  function httpError(status) {
    if (status === 401) return '保存失败：GitHub Token 无效或已过期（401）。请重新生成一个，在控制台执行 localStorage.setItem(\'gh_token\', \'新token\') 后刷新。';
    if (status === 403) return '被 GitHub 拒绝（403）：Token 权限不足、没有 gist 写权限，或请求太频繁。稍等一会儿再试。';
    if (status === 404) return '找不到这个 Gist（404）：请检查 storage.js 里的 GIST_ID 是否正确。';
    return '请求失败（HTTP ' + status + '），请稍后再试。';
  }

  /* 主通道：Gist API。公开 Gist 免 Token，但匿名额度只有每 IP 每小时 60 次，
     共享出口 IP 很容易被别的请求吃光，所以它失败时还有 raw CDN 兜底。 */
  function readFromApi() {
    var url = API_BASE + encodeURIComponent(CONFIG.GIST_ID);
    return fetch(url, { headers: { 'Accept': 'application/vnd.github+json' } })
      .then(function (res) {
        if (!res.ok) throw new Error(httpError(res.status));
        return res.json();
      })
      .then(function (gist) {
        var file = gist.files && gist.files[CONFIG.DATA_FILE];
        if (!file || typeof file.content !== 'string') {
          throw new Error('Gist 里还没有 ' + CONFIG.DATA_FILE + ' 这个文件。');
        }
        return normalizeData(JSON.parse(file.content));
      });
  }

  /* 兜底通道：raw CDN，不受 API 限额影响。
     代价是 CDN 有约 5 分钟缓存，所以只在主通道读不到时用。 */
  function readFromRaw() {
    var url = RAW_BASE + CONFIG.GIST_USER + '/' + CONFIG.GIST_ID
      + '/raw/' + encodeURIComponent(CONFIG.DATA_FILE);
    return fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error('读取 CDN 失败（HTTP ' + res.status + '）');
        return res.text();
      })
      .then(function (text) { return normalizeData(JSON.parse(text)); });
  }

  var Store = {

    /* 从 Gist 读数据（公开 Gist 无需 Token）。成功后写本地缓存。 */
    readData: function () {
      return readFromApi()
        .catch(function (err) {
          return readFromRaw().catch(function () { throw err; });
        })
        .then(function (data) {
          Store.cacheSet(data);
          return data;
        })
        .catch(function (err) {
          if (err instanceof TypeError) throw new Error('连不上 GitHub：请检查网络后重试。');
          throw err;
        });
    },

    /* 把数据写回 Gist（PATCH）。调用前已做双重校验：编辑模式 + Token 存在。 */
    writeData: function (data) {
      var token = localStorage.getItem(KEY_TOKEN);
      if (!token) {
        throw new Error('浏览器里还没有 gh_token，无法保存。');
      }
      var url = API_BASE + encodeURIComponent(CONFIG.GIST_ID);
      var files = {};
      files[CONFIG.DATA_FILE] = { content: JSON.stringify(data, null, 2) };
      var body = JSON.stringify({ files: files });

      return fetch(url, {
        method: 'PATCH',
        headers: {
          'Authorization': 'token ' + token,
          'Content-Type': 'application/json',
          'Accept': 'application/vnd.github+json'
        },
        body: body
      })
        .then(function (res) {
          if (!res.ok) throw new Error(httpError(res.status));
          return res.json();
        })
        .then(function () {
          Store.cacheSet(data); // 保存成功，同步本地缓存
          return data;
        })
        .catch(function (err) {
          if (err instanceof TypeError) throw new Error('连不上 GitHub：请检查网络后重试。');
          throw err;
        });
    },

    /* GitHub Token 管理（只存 localStorage，绝不出现在源码或日志里） */
    hasToken: function () { return !!localStorage.getItem(KEY_TOKEN); },

    /* 本地缓存：断网兜底 */
    cacheSet: function (data) {
      try { localStorage.setItem(KEY_CACHE, JSON.stringify(data)); } catch (e) { /* 存不进就算了 */ }
    },
    cacheGet: function () {
      try {
        var s = localStorage.getItem(KEY_CACHE);
        return s ? normalizeData(JSON.parse(s)) : null;
      } catch (e) { return null; }
    }
  };

  /* 暴露到全局命名空间 PH，供 render.js / main.js 使用 */
  window.PH.Config = CONFIG;
  window.PH.Store = Store;
  window.PH.DEFAULT_DATA = DEFAULT_DATA;
  window.PH.normalizeData = normalizeData;
})();
