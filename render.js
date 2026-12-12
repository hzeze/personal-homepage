/* ==========================================================================
   render.js — 视图层
   把 data.json 渲染成页面（只读 / 编辑两种形态），
   并把编辑后的 DOM 收集回数据对象。
   所有用户数据进 HTML 前都经过 esc() 转义，防止 XSS。
   ========================================================================== */
(function () {
  'use strict';

  window.PH = window.PH || {};

  /* HTML 转义：用户数据渲染前必经 */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var ARROW_SVG = '<svg class="lk-arr" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">'
    + '<path d="M2.5 9.5 9.5 2.5M4 2.5h5.5V8" fill="none" stroke="currentColor" '
    + 'stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* 头像：有图显示图，无图显示名字首字 */
  function avatarHtml(data, edit, avatarValue) {
    var inner;
    if (avatarValue) {
      inner = '<img class="avatar avatar--img" src="' + esc(avatarValue) + '" alt="头像">';
    } else {
      var ch = (data.name || '').trim().charAt(0) || '·';
      inner = '<span class="avatar" aria-hidden="true">' + esc(ch) + '</span>';
    }
    if (edit) {
      return '<button class="avatar-box brackets" type="button" data-act="avatar" data-avatar-box title="更换头像">'
        + inner + '</button>';
    }
    return '<div class="avatar-box brackets" data-avatar-box>' + inner + '</div>';
  }

  /* 链接列表：只读形态 */
  /* 从链接取一个可读的地址：域名 + 路径，邮件取地址本身 */
  function linkMeta(url) {
    if (!url) return '';
    if (/^mailto:/i.test(url)) return url.slice(7);
    try {
      var u = new URL(url);
      var s = u.host.replace(/^www\./i, '');
      var p = u.pathname.replace(/\/$/, '');
      if (p && p !== '/') s += p;
      return s;
    } catch (e) {
      return '';
    }
  }

  function linksHtml(data) {
    return data.links
      .filter(function (l) { return l.name || l.url; })
      .map(function (l) {
        var meta = linkMeta(l.url);
        /* 还没填地址的条目（如待补主页的抖音）：只显示名称，不做成死链 */
        if (!l.url) {
          return '<li class="lk-pending"><span class="lk-name">' + (esc(l.name) || '未命名') + '</span></li>';
        }
        var url = l.url;
        /* 邮件交给系统默认客户端：不加 target，避免先开一个空白标签页 */
        var mail = /^mailto:/i.test(url);
        var attrs = mail ? '' : ' target="_blank" rel="noopener noreferrer"';
        return '<li><a href="' + esc(url) + '"' + attrs + '>'
          + '<span class="lk-name">' + (esc(l.name) || esc(url)) + '</span>'
          + (meta ? '<span class="lk-meta">' + esc(meta) + '</span>' : '')
          + ARROW_SVG + '</a></li>';
      })
      .join('');
  }

  /* 链接列表：编辑形态（输入框 + 删除） */
  function linksEditHtml(data) {
    var rows = data.links.map(function (l) {
      return '<li class="link-edit" data-link-row>'
        + '<input class="le-name" type="text" placeholder="名称" value="' + esc(l.name) + '" maxlength="60">'
        + '<input class="le-url" type="text" placeholder="https://" value="' + esc(l.url) + '" maxlength="500">'
        + '<button class="chip chip--del" type="button" data-act="del-link" aria-label="删除此链接">×</button>'
        + '</li>';
    }).join('');
    return rows
      + '<li><button class="chip add-row" type="button" data-act="add-link">+ 添加链接</button></li>';
  }

  /* 内容区块：正文按空行分段 */
  function bodyHtml(content, edit) {
    var paras = String(content || '').split(/\n+/).filter(function (p) { return p.trim(); });
    if (!paras.length && !edit) return '';
    var inner = paras.length
      ? paras.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('')
      : '';
    if (!edit) return '<div class="sec__body">' + inner + '</div>';
    return '<div class="sec__body" contenteditable="true" data-ph="写点什么…" '
      + 'spellcheck="false">' + inner + '</div>';
  }

  /* ---------- 履历时间线 ---------- */
  function timelineHtml(d) {
    return d.timeline.map(function (t) {
      return '<li class="tl__item">'
        + '<p class="tl__time">' + esc(t.time) + '</p>'
        + '<p class="tl__title">' + esc(t.title) + '</p>'
        + (t.org ? '<p class="tl__org">' + esc(t.org) + '</p>' : '')
        + (t.note ? '<p class="tl__note">' + esc(t.note) + '</p>' : '')
        + '</li>';
    }).join('');
  }

  function timelineEditHtml(d) {
    return d.timeline.map(function (t) {
      return '<li class="row-edit" data-tl-row>'
        + '<input class="ie ie-time" type="text" placeholder="2023 — 至今" value="' + esc(t.time) + '" maxlength="40">'
        + '<input class="ie ie-title" type="text" placeholder="职位 / 阶段" value="' + esc(t.title) + '" maxlength="80">'
        + '<input class="ie ie-org" type="text" placeholder="机构" value="' + esc(t.org) + '" maxlength="80">'
        + '<button class="chip chip--del" type="button" data-act="del-tl" aria-label="删除此条经历">×</button>'
        + '<input class="ie ie-note" type="text" placeholder="一句备注（可留空）" value="' + esc(t.note) + '" maxlength="200">'
        + '</li>';
    }).join('')
      + '<li><button class="chip add-row" type="button" data-act="add-tl">+ 添加经历</button></li>';
  }

  /* ---------- 作品集 ---------- */
  const WORK_ART = `<svg class="work__art" viewBox="0 0 226 160" aria-hidden="true"
      stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
    <g transform="rotate(-7 110 80)">
      <rect x="37" y="29" width="154" height="112" rx="12" fill="currentColor"/>
      <rect x="32" y="23" width="154" height="112" rx="12" fill="#fffdf5"/>
      <path d="M32 48V35a12 12 0 0 1 12-12h130a12 12 0 0 1 12 12v13Z" fill="#ffaaca"/>
      <path d="M47 36h.1m9 0h.1m9 0h.1" stroke-width="5"/>
      <path d="m87 73-22 16 22 16m43-32 22 16-22 16m-14-40-16 49" stroke="var(--cyan)" stroke-width="8"/>
      <path class="pointer" d="m146 103 10 49 11-13 12 19 11-7-13-19 17-4Z" fill="#fff"/>
    </g>
    <path d="M27 4Q26 26 5 29Q24 30 28 52Q30 31 50 28Q30 26 27 4Z" fill="white"/>
    <path d="M201 42l12-8m-8 21 16 2m-20 10 9 9" fill="none"/>
  </svg>`;

  /* 零代码平台：电路线和三层应用界面，各图层可独立展开。 */
  const BUILDER_ART = `<svg class="builder-art" viewBox="0 0 256 196" aria-hidden="true"
      stroke="#191e2b" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="none">
    <g stroke="#a6dcff" stroke-width="2">
      <path d="M3 67h24l15-16h47M9 146h25l19-20h33m89-49h32l19-19h24m-93 75h33l19 19h29"/>
      <path class="builder-signal" d="M3 67h24l15-16h47M9 146h25l19-20h33m164-68h-24l-19 19h-32m73 75h-29l-19-19h-33"/>
      <g fill="#fff8db" stroke="#191e2b">
        <circle cx="3" cy="67" r="4"/><circle cx="9" cy="146" r="4"/>
        <circle cx="250" cy="58" r="4"/><circle cx="248" cy="152" r="4"/>
      </g>
    </g>
    <g class="builder-base">
      <path fill="#191e2b" d="m39 123 89-44 90 44v10q0 5-6 8l-77 39q-7 4-14 0l-76-39q-6-3-6-8Z"/>
      <path fill="#ffa9cd" d="m45 116 76-39q7-4 14 0l77 39q12 6 0 13l-77 39q-7 4-14 0l-76-39q-12-7 0-13Z"/>
    </g>
    <g>
      <path fill="#191e2b" d="m39 96 89-44 90 44v9q0 5-6 8l-77 39q-7 4-14 0l-76-39q-6-3-6-8Z"/>
      <path fill="#78e5d9" d="m45 89 76-39q7-4 14 0l77 39q12 6 0 13l-77 39q-7 4-14 0l-76-39q-12-7 0-13Z"/>
    </g>
    <g class="builder-window">
      <path fill="#191e2b" d="m39 68 89-44 90 44v9q0 5-6 8l-77 39q-7 4-14 0L45 85q-6-3-6-8Z"/>
      <path fill="#fffdf3" d="m45 61 76-39q7-4 14 0l77 39q12 6 0 13l-77 39q-7 4-14 0L45 74q-12-7 0-13Z"/>
      <path fill="#ffce48" d="m45 61 76-39q7-4 14 0l16 8-93 51-13-7q-12-7 0-13Z"/>
      <path d="M56 66h.1m9-5h.1m9-5h.1" stroke-width="5"/>
      <path d="m88 76 50-26m-39 32 36-19m-25 25 43-22" stroke="#2651df" stroke-width="5"/>
    </g>
  </svg>`;

  function worksHtml(d) {
    return d.works.map(function (w, i) {
      const builder = /^AI零代码应用生成平台$/i.test(w.name.replace(/\s+/g, ''));
      const cardClass = builder ? 'work work--builder' : 'work';
      const art = builder ? BUILDER_ART : (i === 0 ? WORK_ART : '');
      var inner = '<span class="work__copy"><span class="work__name">' + (esc(w.name) || esc(w.url)) + '</span>'
        + (w.desc ? '<span class="work__desc">' + esc(w.desc) + '</span>' : '')
        + '</span>' + art;
      /* 没有链接的作品（如公司项目）不做成死链 */
      if (!w.url) return '<div class="' + cardClass + ' work--static">' + inner + '</div>';
      return '<a class="' + cardClass + '" href="' + esc(w.url) + '" target="_blank" rel="noopener noreferrer">'
        + inner + ARROW_SVG
        + '</a>';
    }).join('');
  }

  function worksEditHtml(d) {
    return d.works.map(function (w) {
      return '<div class="row-edit row-edit--work" data-work-row>'
        + '<input class="ie ie-name" type="text" placeholder="作品名称" value="' + esc(w.name) + '" maxlength="80">'
        + '<input class="ie ie-desc" type="text" placeholder="一句话介绍（可留空）" value="' + esc(w.desc) + '" maxlength="200">'
        + '<button class="chip chip--del" type="button" data-act="del-work" aria-label="删除这个作品">×</button>'
        + '<input class="ie ie-url" type="text" placeholder="https://" value="' + esc(w.url) + '" maxlength="500">'
        + '</div>';
    }).join('')
      + '<button class="chip add-row" type="button" data-act="add-work">+ 添加作品</button>';
  }

  /* 空的区块在只读模式下整段隐藏；编辑模式下始终显示，便于添加 */
  function toggleSection(sel, has, edit) {
    var el = $(sel);
    if (!el) return false;
    el.style.display = has || edit ? '' : 'none';
    return has || edit;
  }

  /* 内容区块：整块（只读 / 编辑） */
  function sectionHtml(sec, edit) {
    var titleAttrs = edit
      ? ' contenteditable="true" data-ph="区块标题" spellcheck="false"'
      : '';
    var del = edit
      ? '<button class="chip chip--del sec__del" type="button" data-act="del-sec" aria-label="删除此区块">×</button>'
      : '';
    return '<section class="sec" data-sec>'
      + '<div class="sec__head">'
      + '<h3 class="sec__title"' + titleAttrs + '>' + esc(sec.title) + '</h3>'
      + del
      + '</div>'
      + bodyHtml(sec.content, edit)
      + '</section>';
  }

  /**
   * 渲染整个页面。
   * @param {object} data   页面数据（name / bio / avatar / links / sections）
   * @param {object} opts   { edit: 是否编辑模式 }
   */
  function render(data, opts) {
    opts = opts || {};
    var edit = !!opts.edit;
    var d = window.PH.normalizeData(data);

    document.body.classList.toggle('edit', edit);

    /* 头像 */
    $('[data-avatar-box]').outerHTML = avatarHtml(d, edit, window.PH.state && window.PH.state.avatar);

    /* 名字 / 简介 */
    var nameEl = $('[data-field="name"]');
    var bioEl = $('[data-field="bio"]');
    nameEl.textContent = d.name;
    $('[data-brand-name]').textContent = d.name;
    bioEl.textContent = d.bio;
    [nameEl, bioEl].forEach(function (el, i) {
      if (edit) {
        el.setAttribute('contenteditable', 'true');
        el.setAttribute('spellcheck', 'false');
        el.setAttribute('data-ph', i === 0 ? '名字' : '一句话介绍自己');
      } else {
        el.removeAttribute('contenteditable');
        el.removeAttribute('data-ph');
      }
    });
    bioEl.style.display = d.bio || edit ? '' : 'none';

    /* 链接 */
    var linksEl = $('[data-links]');
    linksEl.innerHTML = edit ? linksEditHtml(d) : linksHtml(d);
    toggleSection('[data-links-section]', d.links.length > 0, edit);

    /* 履历 */
    $('[data-timeline]').innerHTML = edit ? timelineEditHtml(d) : timelineHtml(d);
    toggleSection('[data-timeline-section]', d.timeline.length > 0, edit);

    /* 作品集 */
    $('[data-works]').innerHTML = edit ? worksEditHtml(d) : worksHtml(d);
    toggleSection('[data-works-section]', d.works.length > 0, edit);

    /* 内容区块 */
    var secsEl = $('[data-sections]');
    secsEl.innerHTML = d.sections
      .map(function (s) { return sectionHtml(s, edit); })
      .join('');
    if (edit) {
      secsEl.insertAdjacentHTML('beforeend',
        '<button class="chip add-row" type="button" data-act="add-sec">+ 添加区块</button>');
    }
    toggleSection('#about', d.sections.length > 0, edit);
    const links = $$('#nav a');
    links.forEach(a => { a.hidden = $(a.hash).style.display === 'none'; });
    const github = d.links.find(l => /^https?:\/\/(www\.)?github\.com\//i.test(l.url));
    $('.github').hidden = !github;
    if (github) $('.github').href = github.url;
    const contacts = d.links.filter(l => /^(https?:\/\/|mailto:|tel:)\S+/i.test(l.url));
    $('.actions .primary').hidden = !contacts.length;
    $('[data-contact-options]').innerHTML = linksHtml({ links: contacts });
    const email = contacts.find(l => /^mailto:/i.test(l.url));
    const copy = $('[data-copy-email]');
    copy.dataset.copyEmail = email ? email.url.slice(7).split('?')[0] : '';
    copy.hidden = !copy.dataset.copyEmail;

    $('[data-foot]').textContent = '© ' + new Date().getFullYear() + ' ' + (d.name || '');
    document.title = d.name ? d.name + ' · 个人主页' : '个人主页';
  }

  /**
   * 收集编辑中的 DOM，还原成数据对象（只应在编辑模式调用）。
   * 只读 innerText / input.value，不读 innerHTML，天然避开注入。
   */
  function collect() {
    var data = {
      name: ($('[data-field="name"]') || {}).innerText || '',
      bio: ($('[data-field="bio"]') || {}).innerText || '',
      avatar: (window.PH.state && window.PH.state.avatar) || '',
      links: [],
      timeline: [],
      works: [],
      sections: []
    };

    /* 读取某一行里某个输入框的值 */
    function val(sel, root) {
      var el = $(sel, root);
      return el ? el.value.trim() : '';
    }

    $$('[data-link-row]').forEach(function (row) {
      var n = val('.le-name', row);
      var u = val('.le-url', row);
      if (n || u) data.links.push({ name: n, url: u });
    });

    $$('[data-tl-row]').forEach(function (row) {
      var item = {
        time: val('.ie-time', row),
        title: val('.ie-title', row),
        org: val('.ie-org', row),
        note: val('.ie-note', row)
      };
      if (item.time || item.title || item.org || item.note) data.timeline.push(item);
    });

    $$('[data-work-row]').forEach(function (row) {
      var item = {
        name: val('.ie-name', row),
        desc: val('.ie-desc', row),
        url: val('.ie-url', row)
      };
      if (item.name || item.desc || item.url) data.works.push(item);
    });

    $$('[data-sec]').forEach(function (sec) {
      var title = $('.sec__title', sec);
      var body = $('.sec__body', sec);
      var content = body ? body.innerText.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : '';
      data.sections.push({
        title: title ? title.innerText.trim() : '',
        content: content
      });
    });

    return data;
  }

  window.PH.Render = { render: render, collect: collect, esc: esc };
})();
