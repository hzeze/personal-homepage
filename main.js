/* ==========================================================================
   main.js — 入口
   判断编辑模式（?edit=TOKEN）、加载数据、绑定所有事件。
   安全：进入编辑模式后立即抹掉地址栏参数；Token 永不打印。
   ========================================================================== */
(function () {
  'use strict';

  var PH = window.PH;
  var isEditMode = false;

  /* ---------- 小工具 ---------- */

  /* 全局提示（toast） */
  var toastEl = document.querySelector('[data-toast]');
  var toastTimer = null;
  function toast(msg, isErr) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('is-err', !!isErr);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3200);
  }

  /* ---------- 编辑模式判断 ---------- */
  (function checkEditMode() {
    var params = new URLSearchParams(location.search);
    var editParam = params.get('edit');
    // 令牌不匹配时静默当作访客，不给任何提示
    if (editParam && editParam === PH.Config.EDIT_TOKEN) {
      isEditMode = true;
      // 立即清除地址栏参数，防止令牌随链接 / 截图泄露
      history.replaceState(null, '', location.pathname);
    }
  })();
  PH.isEditMode = isEditMode;

  /* ---------- 数据加载 ---------- */
  function loadData() {
    return PH.Store.readData()
      .catch(function (err) {
        // 云端读不到：先记下真实原因，再退回本地缓存，最后退回默认数据
        console.warn('读取 Gist 失败：' + err.message);
        var cached = PH.Store.cacheGet();
        if (cached) {
          toast('云端暂时连不上，先显示上次的内容。', true);
          return cached;
        }
        return PH.DEFAULT_DATA;
      });
  }

  /* ---------- 保存（含双重校验 + loading 态） ---------- */
  function save(btn) {
    // 双重校验：编辑模式 + Token 存在，缺一不可
    if (!isEditMode) return;
    if (!PH.Store.hasToken()) {
      toast('还没有存 GitHub Token：按 F12 打开控制台执行 localStorage.setItem(\'gh_token\', \'你的token\')，刷新后再保存。', true);
      return;
    }

    var data = PH.Render.collect();
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '保存中…';

    PH.Store.writeData(data)
      .then(function () {
        toast('已保存到 Gist，访客刷新即可看到。');
        PH.Render.render(data, { edit: true }); // 用保存后的数据即时刷新视图
      })
      .catch(function (err) {
        toast(err.message || '保存失败，请稍后再试。', true);
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = label;
      });
  }

  /* ---------- 导出 / 导入 JSON ---------- */
  function exportJson() {
    var data = isEditMode ? PH.Render.collect() : PH.currentData;
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'data.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('已导出 data.json。');
  }

  function importJson(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = PH.normalizeData(JSON.parse(reader.result));
        PH.state = PH.state || {};
        PH.state.avatar = data.avatar;
        PH.Render.render(data, { edit: true });
        toast('已导入，检查无误后点「保存到 Gist」。');
      } catch (err) {
        toast('导入失败：' + (err instanceof SyntaxError ? '不是合法的 JSON 文件。' : err.message), true);
      }
    };
    reader.onerror = function () { toast('文件读取失败，请重试。', true); };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------- 头像：本地图片 → Base64（超过 500KB 用 canvas 压缩） ---------- */
  function pickAvatar(file) {
    if (!file.type || file.type.indexOf('image/') !== 0) {
      toast('请选择图片文件。', true);
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var src = reader.result;
      var img = new Image();
      img.onload = function () {
        // 小图（≤500KB 且尺寸 ≤1024）直接用；否则走 canvas 压缩
        if (file.size <= 500 * 1024 && img.width <= 1024 && img.height <= 1024) {
          setAvatar(src);
          return;
        }
        compressAvatar(img, function (dataUrl) { setAvatar(dataUrl); });
      };
      img.onerror = function () { toast('这张图片读不出来，换一张试试。', true); };
      img.src = src;
    };
    reader.onerror = function () { toast('文件读取失败，请重试。', true); };
    reader.readAsDataURL(file);
  }

  /* canvas 压缩：先限尺寸再降质量，目标 500KB 以内 */
  function compressAvatar(img, done) {
    var MAX_SIDE = 512;
    var scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    var w = Math.max(1, Math.round(img.width * scale));
    var h = Math.max(1, Math.round(img.height * scale));
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);

    var quality = 0.85;
    var dataUrl = canvas.toDataURL('image/jpeg', quality);
    // 还超就继续降质量 / 缩尺寸（Base64 约为二进制的 1.37 倍）
    while (dataUrl.length > 500 * 1024 * 1.37 && quality > 0.3) {
      quality -= 0.15;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    if (dataUrl.length > 500 * 1024 * 1.37) {
      canvas.width = Math.round(w * 0.7);
      canvas.height = Math.round(h * 0.7);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL('image/jpeg', 0.7);
    }
    done(dataUrl);
  }

  function setAvatar(dataUrl) {
    PH.state = PH.state || {};
    PH.state.avatar = dataUrl;
    // 只更新头像区域，不打断正在编辑的其它字段
    var box = document.querySelector('[data-avatar-box]');
    if (box) box.outerHTML =
      '<button class="avatar-box brackets" type="button" data-act="avatar" data-avatar-box title="更换头像">'
      + '<img class="avatar avatar--img" src="' + PH.Render.esc(dataUrl) + '" alt="头像">'
      + '</button>';
    toast('头像已更新，记得点「保存到 Gist」。');
  }

  /* ---------- 事件绑定（全部委托） ---------- */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.getAttribute('data-act');

    switch (act) {
      case 'save':
        save(btn);
        break;
      case 'export':
        exportJson();
        break;
      case 'import':
        document.getElementById('importFile').click();
        break;
      case 'exit':
        // 回到只读视图（清掉查询参数重新打开）
        location.href = location.pathname;
        break;
      case 'avatar':
        document.getElementById('avatarFile').click();
        break;
      case 'add-link': {
        var ul = document.querySelector('[data-links]');
        var li = document.createElement('li');
        li.className = 'link-edit';
        li.setAttribute('data-link-row', '');
        li.innerHTML =
          '<input class="le-name" type="text" placeholder="名称" maxlength="60">'
          + '<input class="le-url" type="text" placeholder="https://" maxlength="500">'
          + '<button class="chip chip--del" type="button" data-act="del-link" aria-label="删除此链接">×</button>';
        ul.insertBefore(li, btn.closest('li'));
        li.querySelector('.le-name').focus();
        break;
      }
      case 'del-link': {
        var row = btn.closest('[data-link-row]');
        if (row) row.remove();
        break;
      }
      case 'add-tl': {
        var tlEl = document.querySelector('[data-timeline]');
        var tlRow = document.createElement('li');
        tlRow.className = 'row-edit';
        tlRow.setAttribute('data-tl-row', '');
        tlRow.innerHTML =
          '<input class="ie ie-time" type="text" placeholder="2023 — 至今" maxlength="40">'
          + '<input class="ie ie-title" type="text" placeholder="职位 / 阶段" maxlength="80">'
          + '<input class="ie ie-org" type="text" placeholder="机构" maxlength="80">'
          + '<button class="chip chip--del" type="button" data-act="del-tl" aria-label="删除此条经历">×</button>'
          + '<input class="ie ie-note" type="text" placeholder="一句备注（可留空）" maxlength="200">';
        tlEl.insertBefore(tlRow, btn.closest('li'));
        tlRow.querySelector('.ie-time').focus();
        break;
      }
      case 'del-tl': {
        var tlDel = btn.closest('[data-tl-row]');
        if (tlDel) tlDel.remove();
        break;
      }
      case 'add-work': {
        var worksEl = document.querySelector('[data-works]');
        var workRow = document.createElement('div');
        workRow.className = 'row-edit row-edit--work';
        workRow.setAttribute('data-work-row', '');
        workRow.innerHTML =
          '<input class="ie ie-name" type="text" placeholder="作品名称" maxlength="80">'
          + '<input class="ie ie-desc" type="text" placeholder="一句话介绍（可留空）" maxlength="200">'
          + '<button class="chip chip--del" type="button" data-act="del-work" aria-label="删除这个作品">×</button>'
          + '<input class="ie ie-url" type="text" placeholder="https://" maxlength="500">';
        worksEl.insertBefore(workRow, btn);
        workRow.querySelector('.ie-name').focus();
        break;
      }
      case 'del-work': {
        var workDel = btn.closest('[data-work-row]');
        if (workDel) workDel.remove();
        break;
      }
      case 'add-sec': {
        var secs = document.querySelector('[data-sections]');
        var sec = document.createElement('section');
        sec.className = 'sec';
        sec.setAttribute('data-sec', '');
        sec.innerHTML =
          '<div class="sec__head">'
          + '<h3 class="sec__title" contenteditable="true" data-ph="区块标题" spellcheck="false"></h3>'
          + '<button class="chip chip--del sec__del" type="button" data-act="del-sec" aria-label="删除此区块">×</button>'
          + '</div>'
          + '<div class="sec__body" contenteditable="true" data-ph="写点什么…" spellcheck="false"></div>';
        secs.insertBefore(sec, btn);
        sec.querySelector('.sec__title').focus();
        break;
      }
      case 'del-sec': {
        var s = btn.closest('[data-sec]');
        if (s) s.remove();
        break;
      }
    }
  });

  /* 隐藏文件选择框的回调 */
  document.getElementById('importFile').addEventListener('change', function () {
    if (this.files && this.files[0]) importJson(this.files[0]);
    this.value = '';
  });
  document.getElementById('avatarFile').addEventListener('change', function () {
    if (this.files && this.files[0]) pickAvatar(this.files[0]);
    this.value = '';
  });

  /* contenteditable：粘贴只保留纯文本；名字 / 简介 / 标题禁回车 */
  document.addEventListener('paste', function (e) {
    var t = e.target.closest ? e.target.closest('[contenteditable="true"]') : null;
    if (!t) return;
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var t = e.target.closest ? e.target.closest('[data-field="name"], [data-field="bio"], .sec__title') : null;
    if (t) e.preventDefault();
  });

  // 编辑时同步预览导航名称，初次加载、保存和导入由 render 统一更新。
  document.querySelector('[data-field="name"]').addEventListener('input', e => {
    document.querySelector('[data-brand-name]').textContent = e.target.textContent;
  });

  const themeSwitch = document.querySelector('.theme');
  const root = document.documentElement;
  function syncTheme() {
    const dark = root.dataset.theme === 'dark';
    themeSwitch.setAttribute('aria-checked', String(dark));
    themeSwitch.title = dark ? '切换到浅色模式' : '切换到深色模式';
    document.querySelector('meta[name="theme-color"]').content =
      getComputedStyle(root).getPropertyValue('--bg').trim();
  }
  syncTheme();
  themeSwitch.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    syncTheme();
    try {
      localStorage.setItem('ph_theme', root.dataset.theme);
    } catch {
      // 禁用本地存储时，仍可在当前页面切换。
    }
  });

  // 固定名片在页尾仍可点击。保留原锚点作为不支持 dialog 时的后备。
  const contactDialog = document.getElementById('contact-dialog');
  const copyEmail = contactDialog.querySelector('[data-copy-email]');
  document.querySelector('[aria-controls="contact-dialog"]').addEventListener('click', e => {
    if (!contactDialog.showModal || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    copyEmail.textContent = '复制邮箱';
    contactDialog.showModal();
  });
  contactDialog.addEventListener('click', e => {
    if (e.target === contactDialog) contactDialog.close();
  });
  copyEmail.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(copyEmail.dataset.copyEmail);
      copyEmail.textContent = '邮箱已复制';
    } catch {
      const address = contactDialog.querySelector('a[href^="mailto:" i] .lk-meta');
      if (address) window.getSelection().selectAllChildren(address);
      copyEmail.textContent = '请手动复制邮箱';
    }
  });

  const menu = document.querySelector('.menu');
  const nav = document.querySelector('#nav');
  function openMenu(open) {
    menu.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
  }
  menu.addEventListener('click', () => openMenu(!nav.classList.contains('open')));
  document.addEventListener('click', e => {
    if (!menu.contains(e.target)) openMenu(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      openMenu(false);
      menu.focus();
    }
  });

  // 资料过长时先允许整栏随页面滚动，最后一行进入视口后再固定。
  const profile = document.querySelector('.hero');
  if ('ResizeObserver' in window) {
    new ResizeObserver(([entry]) => {
      profile.style.setProperty('--profile-height', entry.contentRect.height + 'px');
    }).observe(profile);
  }

  const anchors = Array.from(nav.children);
  function updateNav() {
    const visible = anchors.filter(a => !a.hidden);
    const first = visible[0];
    const target = visible.find(a => a.hash === location.hash);
    const current = visible.filter(a =>
      document.querySelector(a.hash).getBoundingClientRect().top <= innerHeight * .32).pop();
    const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    // 短栏目可能共享同一个页底位置，优先标记刚跳转到的可见栏目。
    const atEnd = target && document.querySelector(target.hash).getBoundingClientRect().top >= nav.offsetHeight;
    const active = bottom && scrollY > 0
      ? (atEnd ? target : visible[visible.length - 1])
      : current || first;
    anchors.forEach(a => {
      if (a === active) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', updateNav, { passive: true });
  window.addEventListener('resize', updateNav);
  window.addEventListener('hashchange', updateNav);

  /* ---------- 启动 ---------- */
  function boot() {
    if (isEditMode) {
      var bar = document.querySelector('[data-editbar]');
      bar.hidden = false;
      // 没存 Token 时给出首次使用引导
      document.querySelector('[data-token-hint]').hidden = PH.Store.hasToken();
    }

    if (!isEditMode) {
      const initial = PH.Store.cacheGet() || PH.DEFAULT_DATA;
      PH.currentData = initial;
      PH.state = { avatar: initial.avatar };
      PH.Render.render(initial, { edit: false });
      updateNav();
    }
    loadData().then(function (data) {
      PH.currentData = data;
      PH.state = { avatar: data.avatar };
      PH.Render.render(data, { edit: isEditMode });
      updateNav();
    });
  }

  boot();
})();
