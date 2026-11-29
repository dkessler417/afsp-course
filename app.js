/* AFSP 2026 Refresher course app. Data comes from course.js (window.COURSE). */
(function () {
  'use strict';
  const C = window.COURSE;
  const KEY = 'afsp2026-progress-v1';
  const PREVIEW = 0.3;
  const $ = id => document.getElementById(id);

  // ---------- progress storage ----------
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  let P = Object.assign({ done: {}, pos: {}, last: null, speed: 1 }, load());
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* storage unavailable */ }
  }

  // ---------- lookups ----------
  const allSegs = [];
  C.modules.forEach((m, mi) => m.segments.forEach((s, si) => allSegs.push({ m, mi, s, si })));
  const findSeg = id => allSegs.find(x => x.s.id === id);
  const fmt = t => {
    t = Math.max(0, Math.round(t));
    return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  };
  const segLen = s => s.end - s.start;
  const modDone = m => m.segments.filter(s => P.done[s.id]).length;

  // ---------- views ----------
  const views = ['home', 'module', 'player'];
  let currentModule = null, current = null;

  function show(view, title, back) {
    views.forEach(v => { $(v).hidden = v !== view; });
    $('barTitle').textContent = title;
    $('backBtn').hidden = !back;
    window.scrollTo(0, 0);
  }

  function renderHome() {
    if (current) leavePlayer();
    const total = allSegs.length;
    const done = allSegs.filter(x => P.done[x.s.id]).length;
    const pct = Math.round(100 * done / total);
    $('overallText').textContent = pct + '%';
    $('overallMeter').style.width = pct + '%';
    const last = P.last && findSeg(P.last);
    if (last) {
      $('resumeBtn').hidden = false;
      $('resumeNote').textContent = 'Last watched: ' + last.m.short + ', ' + last.s.title;
    } else {
      $('resumeBtn').hidden = done === total;
      $('resumeBtn').textContent = 'Start';
      $('resumeNote').textContent = done + ' of ' + total + ' segments complete';
    }
    if (last) $('resumeBtn').textContent = 'Resume';
    const wrap = $('modules');
    wrap.innerHTML = '';
    C.modules.forEach((m, i) => {
      const d = modDone(m), n = m.segments.length;
      const mins = Math.round(m.segments.reduce((a, s) => a + segLen(s), 0) / 60);
      const b = document.createElement('button');
      b.className = 'card module-card';
      b.innerHTML =
        '<div class="mod-num">MODULE ' + (i + 1) + '</div>' +
        '<div class="mod-title"></div>' +
        '<div class="mod-row"><span>' + n + ' segments, ' + mins + ' min</span><span>' + d + '/' + n + ' done</span></div>' +
        '<div class="meter"><div style="width:' + Math.round(100 * d / n) + '%"></div></div>';
      b.querySelector('.mod-title').textContent = m.title;
      b.onclick = () => openModule(m, true);
      wrap.appendChild(b);
    });
    show('home', 'AFSP 2026 Refresher', false);
  }

  function openModule(m, push) {
    if (current) leavePlayer();
    currentModule = m;
    const d = modDone(m), n = m.segments.length;
    $('modTitle').textContent = m.title;
    $('modMeta').textContent = d + ' of ' + n + ' segments complete';
    $('modMeter').style.width = Math.round(100 * d / n) + '%';
    const list = $('segList');
    list.innerHTML = '';
    m.segments.forEach((s, i) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.className = 'seg-item' + (P.last === s.id ? ' current' : '');
      const on = !!P.done[s.id];
      const pos = P.pos[s.id];
      const sub = fmt(segLen(s)) + (pos && !on ? ' · stopped at ' + fmt(pos - s.start) : '') + (on ? ' · complete' : '');
      b.innerHTML = '<span class="check' + (on ? ' on' : '') + '">' + (on ? '✓' : (i + 1)) + '</span>' +
        '<span class="seg-text"><div class="seg-name"></div><div class="seg-sub"></div></span>';
      if (!on) b.querySelector('.check').style.color = 'var(--muted)';
      b.querySelector('.seg-name').textContent = s.title;
      b.querySelector('.seg-sub').textContent = sub;
      b.onclick = () => openSegment(s.id, true);
      li.appendChild(b);
      list.appendChild(li);
    });
    show('module', m.short, true);
    if (push) history.pushState({ v: 'module', m: m.id }, '');
  }

  // ---------- player ----------
  const video = $('video');
  let seeking = false;

  function openSegment(id, push) {
    const x = findSeg(id);
    if (!x) return renderHome();
    current = x;
    currentModule = x.m;
    P.last = id; save();
    $('segCrumb').textContent = x.m.short + ' · Segment ' + (x.si + 1) + ' of ' + x.m.segments.length + ' · ' + fmt(segLen(x.s));
    $('segTitle').textContent = x.s.title;
    renderKeyPoints(x.s);
    updateDoneBtn();
    const nxt = allSegs[allSegs.indexOf(x) + 1];
    $('nextBtn').hidden = !nxt;
    show('player', x.m.short, true);
    if (push) history.pushState({ v: 'player', s: id }, '');

    // At a segment's very start the frame is still the previous slide for a tenth of a second,
    // so the paused preview sits just past it; pressing play rewinds to the true start.
    const startAt = (P.pos[id] && P.pos[id] < x.s.end - 3) ? P.pos[id] : x.s.start + PREVIEW;
    const src = 'videos/' + x.m.video;
    $('loading').hidden = false;
    const go = () => {
      video.currentTime = startAt;
      video.playbackRate = P.speed || 1;
      $('loading').hidden = true;
      updateTime();
    };
    if (!video.src.endsWith(src)) {
      video.src = src;
      video.addEventListener('loadedmetadata', go, { once: true });
      video.load();
    } else if (video.readyState >= 1) {
      go();
    } else {
      video.addEventListener('loadedmetadata', go, { once: true });
    }
  }

  function leavePlayer() {
    if (!current) return;
    if (!video.paused) video.pause();
    savePos();
    current = null;
  }

  function savePos() {
    if (!current) return;
    const t = video.currentTime;
    if (t > current.s.start + 2 && t < current.s.end - 3) P.pos[current.s.id] = t;
    save();
  }

  function renderKeyPoints(s) {
    const kp = $('keyPoints');
    kp.innerHTML = '';
    s.slides.forEach(sl => {
      const h = document.createElement('h4');
      h.textContent = sl.title;
      kp.appendChild(h);
      const ul = document.createElement('ul');
      sl.bullets.forEach(b => { const li = document.createElement('li'); li.textContent = b; ul.appendChild(li); });
      kp.appendChild(ul);
      if (sl.answer) {
        const btn = document.createElement('button');
        btn.className = 'secondary answer-btn';
        btn.textContent = 'Show answer';
        const ans = document.createElement('div');
        ans.className = 'answer';
        ans.textContent = sl.answer;
        ans.hidden = true;
        btn.onclick = () => { ans.hidden = !ans.hidden; btn.textContent = ans.hidden ? 'Show answer' : 'Hide answer'; };
        kp.appendChild(btn);
        kp.appendChild(ans);
      }
    });
  }

  function updateDoneBtn() {
    const on = current && P.done[current.s.id];
    const b = $('doneBtn');
    b.textContent = on ? '✓ Completed' : 'Mark complete';
    b.classList.toggle('done', !!on);
  }

  function updateTime() {
    if (!current) return;
    const s = current.s, len = segLen(s);
    const t = Math.min(Math.max(video.currentTime - s.start, 0), len);
    $('timeText').textContent = fmt(t) + ' / ' + fmt(len);
    if (!seeking) $('scrub').value = Math.round(1000 * t / len);
    $('playBtn').innerHTML = video.paused ? '&#9654;' : '&#10073;&#10073;';
  }

  let lastSaved = 0;
  video.addEventListener('timeupdate', () => {
    if (!current) return;
    const s = current.s;
    if (video.currentTime >= s.end - 0.15) {
      video.pause();
      video.currentTime = s.end - 0.1;
      if (!P.done[s.id]) { P.done[s.id] = true; delete P.pos[s.id]; save(); updateDoneBtn(); }
    } else if (video.currentTime < s.start - 0.5) {
      video.currentTime = s.start;
    }
    if (Date.now() - lastSaved > 4000) { savePos(); lastSaved = Date.now(); }
    updateTime();
  });
  video.addEventListener('play', updateTime);
  video.addEventListener('pause', () => { updateTime(); savePos(); });
  video.addEventListener('waiting', () => { $('loading').hidden = false; });
  video.addEventListener('playing', () => { $('loading').hidden = true; });
  video.addEventListener('canplay', () => { $('loading').hidden = true; });
  video.addEventListener('click', togglePlay);

  function togglePlay() {
    if (!current) return;
    if (video.paused) {
      const t = video.currentTime, s = current.s;
      if (t >= s.end - 0.5 || t <= s.start + PREVIEW + 0.05) video.currentTime = s.start;
      video.play().catch(() => {});
    } else video.pause();
  }
  $('playBtn').onclick = togglePlay;
  $('rewBtn').onclick = () => { if (current) video.currentTime = Math.max(current.s.start, video.currentTime - 10); };
  $('fwdBtn').onclick = () => { if (current) video.currentTime = Math.min(current.s.end - 0.2, video.currentTime + 10); };
  const scrub = $('scrub');
  scrub.addEventListener('input', () => {
    seeking = true;
    if (!current) return;
    const s = current.s;
    $('timeText').textContent = fmt(segLen(s) * scrub.value / 1000) + ' / ' + fmt(segLen(s));
  });
  scrub.addEventListener('change', () => {
    if (current) {
      const s = current.s;
      video.currentTime = Math.min(s.start + segLen(s) * scrub.value / 1000, s.end - 0.2);
    }
    seeking = false;
  });
  const speeds = [1, 1.25, 1.5, 1.75, 2, 0.75];
  function showSpeed() { $('speedBtn').textContent = (P.speed || 1) + 'x'; }
  $('speedBtn').onclick = () => {
    const i = speeds.indexOf(P.speed || 1);
    P.speed = speeds[(i + 1) % speeds.length];
    video.playbackRate = P.speed;
    save(); showSpeed();
  };
  showSpeed();
  $('fsBtn').onclick = () => {
    const st = $('stage');
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    (st.requestFullscreen ? st.requestFullscreen() : Promise.reject()).then(() => {
      try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) {}
    }).catch(() => { if (video.webkitEnterFullscreen) video.webkitEnterFullscreen(); });
  };

  $('doneBtn').onclick = () => {
    if (!current) return;
    const id = current.s.id;
    if (P.done[id]) delete P.done[id]; else { P.done[id] = true; delete P.pos[id]; }
    save(); updateDoneBtn();
  };
  $('nextBtn').onclick = () => {
    if (!current) return;
    const nxt = allSegs[allSegs.indexOf(current) + 1];
    if (!nxt) return;
    if (!P.done[current.s.id]) { P.done[current.s.id] = true; delete P.pos[current.s.id]; save(); }
    leavePlayer();
    history.replaceState({ v: 'player', s: nxt.s.id }, '');
    openSegment(nxt.s.id, false);
  };

  // ---------- navigation ----------
  $('backBtn').onclick = () => history.back();
  $('resumeBtn').onclick = () => {
    let id = P.last;
    if (!id || !findSeg(id)) {
      const first = allSegs.find(x => !P.done[x.s.id]) || allSegs[0];
      id = first.s.id;
    } else if (P.done[id]) {
      const after = allSegs.slice(allSegs.indexOf(findSeg(id)) + 1).find(x => !P.done[x.s.id]);
      if (after) id = after.s.id;
    }
    const x = findSeg(id);
    history.pushState({ v: 'module', m: x.m.id }, '');
    openModule(x.m, false);
    openSegment(id, true);
  };
  $('resetBtn').onclick = () => {
    if (!confirm('Clear all progress on this phone?')) return;
    P = { done: {}, pos: {}, last: null, speed: P.speed || 1 };
    save(); renderHome();
  };
  window.addEventListener('popstate', e => {
    const st = e.state;
    if (!st) { renderHome(); return; }
    if (st.v === 'module') {
      const m = C.modules.find(mm => mm.id === st.m);
      m ? openModule(m, false) : renderHome();
    } else if (st.v === 'player') {
      openSegment(st.s, false);
    } else renderHome();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) savePos(); });
  window.addEventListener('pagehide', savePos);

  history.replaceState(null, '');
  renderHome();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
