// One cursor per TV browser. Only displayed media time consumes a turn.
window.startReels = (root, scene, bus) => {
  const api = window.pikaraokeConfig.basePath + "/api/reels";
  const storage = "club-reels:" + api;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storage)) || {}; } catch {}
  let positions = saved.positions || {}, clips = [], index = 0, gap = 0;
  let remaining = 0, used = 0, film, last, stop, signature, full, paused = false;
  let theater = false;
  let loading = false, ready = false, wait = 0, timestamp = performance.now();
  const key = c => [c.file,c.start,c.end].join("/");
  const current = () => clips[index];
  const visible = () => !root.hidden && !document.hidden &&
    !root.classList.contains("ceremony") && !root.classList.contains("game-night") &&
    document.getElementById("score").style.display === "none" &&
    document.getElementById("screensaver").style.visibility !== "visible" &&
    !document.getElementById("permissions-modal").classList.contains("is-active");

  let savedText;
  function save() {
    if (!current()) return;
    saved = {positions, active:key(current()), used, remaining};
    const value=JSON.stringify(saved);
    if (value===savedText) return;
    try { localStorage.setItem(storage,value);savedText=value; } catch {}
  }
  function show(active) {
    const changed = active !== root.classList.contains("rolling");
    root.classList.toggle("rolling",active);
    root.classList.toggle("cinema",active && full && root.classList.contains("lobby"));
    const sky = !!(active && current()?.sky && !full && root.classList.contains("lobby"));
    if (changed || theater !== sky) {
      theater = sky;
      scene(active,sky ? film : null);
    }
  }
  function record() {
    if (!ready || !film || film.seeking) return;
    const time = film.currentTime;
    used += Math.max(0,time-last);
    positions[key(current())] = last = time;
  }
  function unload() {
    if (!film) return;
    film.pause();
    const old = film;
    film = null;
    ready = false;
    old.remove();
    old.removeAttribute("src");
    old.load();
    show(false);
  }
  let cutting=false, finishWipe, revealAt=0;
  function advance(ended,delay,transition=false) {
    if (cutting) return;
    if (transition && clips.length===1 && delay===0 && ready) {
      if (ended) {
        positions[key(current())] = last = current().start;
        film.currentTime = last;
      }
      used=0;
      save();
      return;
    }
    if (transition && window.clubWipe && root.classList.contains("rolling") &&
        visible() && (clips.length>1 || delay>0) && !root.classList.contains("wiping")) {
      cutting=true;
      film.pause();
      finishWipe=window.clubWipe(root,()=>{
        revealAt=performance.now()+(window.clubWipe.duration?.() ?? 1500)*.33;
        cutting=false;
        advance(ended,delay);
      });
      return;
    }
    if (ended) positions[key(current())] = current().start;
    unload();
    index = (index+1) % clips.length;
    used = 0;
    remaining = delay;
    full = current().full;
    save();
  }
  function load() {
    const c = current();
    const v = film = document.createElement("video");
    v.className = "club-reel";
    v.muted = v.defaultMuted = v.playsInline = v.disableRemotePlayback = true;
    v.preload = "auto";
    wait = 0;
    const skip = () => { if (v === film) advance(false, Math.max(3,gap)); };
    v.onerror = skip;
    v.onloadedmetadata = () => {
      if (v !== film) return;
      stop = Math.min(c.end || Infinity, v.duration);
      if (!(stop > c.start)) return skip();
      const resume = positions[key(c)];
      last = resume >= c.start && resume < stop ? resume : c.start;
      v.currentTime = last;
      ready = true;
    };
    v.onended = () => { if (v === film) advance(true,gap,true); };
    v.onplaying = () => { if (v === film && visible() && !paused) show(true); };
    v.src = api + "/media/" + c.file;
    root.prepend(v);
  }
  function tick() {
    const now = performance.now(), dt = Math.min(.5,(now-timestamp)/1000);
    timestamp = now;
    if (!current()) return;
    record();
    if (!visible() || paused) {
      if (root.classList.contains("wiping")) finishWipe?.();
      if (film && !film.paused) { film.pause(); save(); }
      show(false);
      return;
    }
    if (cutting) return;
    if (remaining > 0) { remaining = Math.max(0,remaining-dt); return; }
    if (!film) return load();
    if (ready && (last >= stop || (current().turn && used >= current().turn)))
      return advance(last >= stop, gap,true);
    if (!ready || film.readyState < 2 || film.seeking) {
      if ((wait += dt) > 15) advance(false,Math.max(3,gap));
      return;
    }
    wait = 0;
    if (now < revealAt && root.classList.contains("wiping")) return;
    if (film.paused) {
      const v = film;
      v.play().catch(() => { if (v === film && visible() && !paused) advance(false,5); });
    } else if (root.classList.contains("rolling")) show(true);
  }
  let dirty=false;
  async function refresh() {
    if (loading) {dirty=true;return;}
    loading = true;
    try {
      const res = await fetch(api,{cache:"no-store",signal:AbortSignal.timeout(4500)});
      if (!res.ok) throw Error();
      const data = await res.json();
      const next = JSON.stringify(data);
      if (next === signature) return;
      finishWipe?.(); record(); save(); unload();
      signature = next;
      clips = data.clips;
      gap = data.gap;
      paused = false;
      index = Math.max(0,clips.findIndex(c => key(c) === saved.active));
      full = current()?.full;
      used = current() && key(current()) === saved.active ? saved.used || 0 : 0;
      remaining = Math.min(gap,saved.remaining || 0);
    } catch {
      finishWipe?.(); record(); save(); unload(); clips = []; signature = null;
    } finally {
      loading = false;
      if(dirty) {dirty=false;refresh();}
    }
  }
  bus?.on("reels_change",refresh);
  bus?.on("connect",refresh);
  refresh();
  setInterval(refresh,5000);
  setInterval(tick,80);
  setInterval(save,1500);
  document.addEventListener("visibilitychange",tick);
  window.addEventListener("pagehide",() => { record(); save(); film?.pause(); });
  const observer = new MutationObserver(tick);
  for (const node of [root,...document.querySelectorAll("#score,#screensaver,#permissions-modal")])
    observer.observe(node,{attributes:true,attributeFilter:["hidden","class","style"]});
  return command => {
    if (!current()) return;
    if (command === "reel_pause") paused = !paused;
    if (command === "reel_next") { record(); advance(false,0,true); paused = false; }
    if (command === "reel_full") {
      // If the old section has ended, apply Full to the incoming one.
      tick();
      if (cutting) finishWipe?.();
      full = !full; remaining = 0; paused = false;
    }
    if (["photos","nature","visitor","next"].includes(command)) {
      finishWipe?.(); record(); unload(); remaining = 10;
    }
    tick();
  };
};
