// These are the only shapes that can be displayed. A cheer carries no text,
// name, sound or score. The phone and TV use the same locally bundled icons.
window.ClubLive = (() => {
  const icons = {
    heart: ["heart", "Love", "Amor", "#ff759f"],
    clap: ["hands-clapping", "Clap", "Aplausos", "#ffda75"],
    fire: ["fire", "Fire", "Fuego", "#ff9162"],
    guitar: ["guitar", "Rock", "Guitarra", "#bd9cff"],
    star: ["shooting-star", "Star", "Estrella", "#70deff"],
    alien: ["flying-saucer", "UFO", "Ovni", "#80ffc4"]
  };
  const node = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  function glyph(icon) {
    const i = node("i", "", "ph ph-" + icon);
    i.setAttribute("aria-hidden", "true");
    return i;
  }
  function badge(kind) {
    const [icon,,, color] = icons[kind];
    const n = node("span", "", "cheer-icon");
    n.style.setProperty("--tint", color);
    n.dataset.kind = kind;
    n.append(glyph(icon));
    return n;
  }

  let layer, lane = 0;
  function clear() { layer?.replaceChildren(); }
  function show(data, np, hidden) {
    if (!data?.kind) return clear();
    if (!Object.hasOwn(icons, data.kind) || !np?.now_playing ||
        !np.playback_id || data.play !== np.playback_id || hidden ||
        document.hidden || !window.partyStage) return;
    if (!layer?.isConnected) {
      layer = node("div");
      layer.id = "cheer-layer";
      layer.setAttribute("aria-hidden", "true");
      document.body.append(layer);
      document.addEventListener("visibilitychange", clear);
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const slot = lane++ % (reduced ? 2 : 6);
    layer.querySelector('[data-slot="' + slot + '"]')?.remove();
    const puff = node("div", "", "cheer-burst");
    puff.dataset.slot = slot;
    puff.style[slot % 2 ? "right" : "left"] = "1.15vw";
    puff.style.top = (28 + Math.floor(slot/2) * 17) + "vh";
    puff.append(badge(data.kind));
    if (!reduced) for (let i=0; i<5; i++) {
      const spark = node("b", "✦");
      spark.style.setProperty("--ray", (72*i) + "deg");
      puff.append(spark);
    }
    layer.append(puff);
    setTimeout(() => puff.remove(), reduced ? 1050 : 1950);
  }

  function phone(call, refresh) {
    const root = document.getElementById("party-ready");
    const cheers = document.getElementById("audience");
    const report = cheers.querySelector("[role=status]");
    const grid = cheers.querySelector(".cheer-grid");
    const ready = root.querySelector(".ready-list");
    const pause = root.querySelector("[data-break]");
    const toggle = root.querySelector("[data-reaction-switch]");
    const feedback = root.querySelector("[role=status]");
    const hint = "Silent on TV · Sin sonido";
    let state, np = window.lastNp, play, sending = false, fade;
    function turn(next) {
      np = next;
      const id = np?.now_playing && !np.now_loading && np.playback_id;
      if (play !== id || !state?.reactions) {
        clearTimeout(fade);
        report.textContent = hint;
        play = id;
      }
      cheers.hidden = !play || !state?.reactions;
      if (!state?.host) return;
      const hold = np?.party_break ?? state.ready.break;
      const playing = np?.now_playing || np?.now_loading;
      pause.textContent = hold ? (playing ? "Cancel Party Break" : "Resume queue") :
        (playing ? "Break after this song" : "Start Party Break");
      pause.prepend(glyph(hold ? "play-circle" : "coffee"));
      pause.dataset.action = hold ? "break_off" : "break_on";
      pause.nextElementSibling.textContent = hold ?
        (playing ? "This song will finish. The next one will wait." :
          (np?.autoplay ?? state.ready.autoplay) ? "Resuming restarts the Autoplay countdown." :
          "After resuming, the next singer taps Start.") :
        "Hold the queue for games or snacks. New requests are welcome.";
      root.classList.toggle("holding", hold);
      root.querySelector("summary small").textContent = hold ?
        (playing ? "Break after this song" : "Queue held · Resume here") :
        (!state.ready.local ? "Check the Mac TV" : !state.ready.songs ? "Check the library" :
          state.ready.alerts ? "Review alerts" : state.ready.songs.toLocaleString() + " songs · Check sound");
    }

    for (const [kind,[,en,es,color]] of Object.entries(icons)) {
      const button = node("button");
      button.type = "button";
      button.dataset.cheer = kind;
      button.style.setProperty("--tint", color);
      button.append(badge(kind), node("b", en));
      const spanish = node("small", es);
      spanish.lang = "es";
      button.append(spanish);
      grid.append(button);
      button.onclick = async () => {
        if (sending || cheers.hidden || !play) return;
        const current = play;
        sending = true;
        grid.classList.add("cooling");
        button.classList.add("sent");
        clearTimeout(fade);
        report.textContent = "Sending… / Enviando…";
        try {
          await call("phone", "react", {kind, play: current});
          if (play === current) report.textContent = "Sent! / ¡Listo!";
        } catch (e) {
          if (play === current) report.textContent = e.message;
        } finally {
          fade = setTimeout(() => {report.textContent = hint;}, 1700);
          setTimeout(() => {
            grid.classList.remove("cooling");
            button.classList.remove("sent");
            sending = false;
          }, 1050);
        }
      };
    }

    function row(icon, title, text, warn=false) {
      const r = node("div", "", warn ? "check" : "");
      const copy = node("div");
      copy.append(node("b", title), node("span", text));
      r.append(glyph(icon), copy);
      ready.append(r);
    }
    function update(s) {
      state = s;
      root.hidden = !s?.host;
      turn(np);
      ready.replaceChildren();
      if (root.hidden) return;
      const r = s.ready;
      row("television", r.local === 1 ? "Mac TV visible" : r.local ? "Multiple Mac TVs" : "Mac TV missing",
        !r.local ? "Open the local Club player and keep it visible." : r.screens > 1 ?
          r.screens + " visible players. Close extras to avoid echoes." : "One local Club player connected.",
        r.local !== 1 || r.screens > 1);
      if (r.search) row("magnifying-glass", "Library search · " + r.search,
        r.uploading ? r.uploading + " of 3 phone transfers active." :
          r.search === "Blood ready" ? "Starts on the first song search." :
          "Search stays available even when the native helper is offline.");
      row("music-notes", r.songs.toLocaleString() + " songs indexed · " + r.queue + " queued",
        !r.songs ? "Check the song drive and library." : r.alerts ? r.alerts + " host alert(s). Review Settings." :
        "Try a familiar local song before the party.", !r.songs || !!r.alerts);
      row("wifi-high", "Recent connections · " + r.phones,
        "Browsers seen in 45 seconds, including yours. " + r.singers + " singers in Backstage.");
      row("speaker-high", "AUX · Listen to confirm", s.passthrough || s.geek.enabled ?
        "Check mic passthrough and Geek Mode for output-only AUX." :
        "Mic passthrough and Geek Mode off. Mix voices on the machine.", true);
      row("queue", r.autoplay ? "Autoplay · " + r.delay + " s delay" : "Manual start · Singer taps Start",
        "Fair queue " + (r.fair ? "on" : "off") + " · Lucky Points " + (r.score ? "on" : "off") + " in Settings.");
      row("qr-code", r.qr ? "QR and overlays enabled" : "QR or overlays hidden",
        (r.screensaver ? "Screensaver after " + r.screensaver + " s" : "Screensaver off") +
        (r.awake ? " · Keep awake on" : " · Check Mac sleep settings"), !r.qr || !r.awake);
      row("users-three", !s.active ? "Backstage closed" : s.shared ? "Remote shared" : "Remote locked",
        !s.active ? "Open Backstage to allow reactions and invitations." :
        "Reactions " + (s.reactions ? "on" : "paused") + " · Talking emcee " + (s.voice.enabled ? "on" : "off"));
      toggle.hidden = !s.active;
      toggle.textContent = s.reactions ? "Pause audience reactions" : "Allow audience reactions";
      toggle.prepend(glyph("hands-clapping"));
      toggle.dataset.action = s.reactions ? "reactions_off" : "reactions_on";
      toggle.nextElementSibling.textContent = s.active ? "Independent of remote lock. Lucky Points stay random." : "";
    }
    for (const b of root.querySelectorAll("[data-go]")) {
      b.onclick = () => {
        const target = document.getElementById(b.dataset.go);
        document.getElementById("party-tools").open = true;
        target.open = true;
        target.querySelector("summary").focus({preventScroll:true});
        target.scrollIntoView({block:"start"});
      };
    }
    for (const b of [pause, toggle, root.querySelector("[data-check]")]) {
      b.onclick = async () => {
        if (b.disabled || root.hidden) return;
        b.disabled = true;
        feedback.textContent = "Checking…";
        try {
          const action = b.dataset.action;
          if (action) await call("host", action);
          await refresh();
          feedback.textContent = action ? "Updated." : "Checked just now.";
        } catch(e) {feedback.textContent = e.message;}
        finally {b.disabled = false;}
      };
    }
    root.ontoggle = () => { if (root.open && !root.hidden) refresh().catch(()=>{}); };
    return {update,turn,hostOpen:()=>!root.hidden && root.open};
  }
  return {phone,show,clear,icons};
})();
