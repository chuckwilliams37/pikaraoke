// The phone shell persists across pages. Only Home owns the regular party poll.
(() => {
  const sheet = document.getElementById("remote-sheet");
  if (!sheet || window.clubRemote) return;
  window.clubPartyCall = async (endpoint, action, data = {}, actor) => {
    let response, result;
    try {
      response = await fetch(window.pikaraokeConfig.basePath + "/api/party/" + endpoint, {
        method: "POST", headers: {"Content-Type":"application/json", "X-Party":"1"},
        body: JSON.stringify(action==="react" ? {action,...data} : {action, acting_as:actor, ...data}),
        signal: AbortSignal.timeout(["ai","chatgpt"].includes(action)?70000:6000)
      });
      result = await response.json();
    } catch {
      throw Error("Connection interrupted. Check the TV or queue before trying again.");
    }
    if (!response.ok) throw Error(response.status===403 ?
      "Access changed. Check your host sign-in or ask the host to share the remote." :
      result.error || "Please refresh and try again.");
    return result;
  };

  const panel = document.getElementById("tv-remote");
  const launch = document.getElementById("remote-launch");
  const access = document.getElementById("remote-access");
  const get = selector => panel.querySelector(selector);
  const key = id => get('[data-command="' + id + '"]');
  const graphics=window.createGraphicsPhone?.(sheet,get("#graphics-panel"));
  const feedback = get("[role=status]");
  const expand = get("[data-expand]");
  const retry = access.querySelector("button");
  let slot, homePoll, np, party, opener, revision = 0, busy = false;
  let taps = 0, previousTap = 0, dismiss;
  function report(message, success=false) {
    clearTimeout(dismiss);
    feedback.textContent = message;
    if (success) dismiss = setTimeout(() => { feedback.textContent = ""; }, 2200);
  }

  function turn(data) {
    if (data.playback_id !== np?.playback_id || data.up_next_file !== np?.up_next_file) report("");
    np = data;
    const playing = !!np.now_playing;
    const loading = !!np.now_loading;
    const waiting = !playing && !loading && !!np.up_next;
    const held = !playing && !!np.party_break;
    const canStart = waiting && !held && !np.autoplay;
    panel.dataset.transport = String(playing || loading || (waiting && !held));
    const play = key("play");
    play.querySelector("i").className = "ph ph-" + (playing && !np.is_paused ? "pause" : "play");
    play.querySelector("span").textContent = playing ? (np.is_paused ? "Resume" : "Pause")
      : loading || (waiting && np.autoplay && !held) ? "Starting…" : "Start";
    play.disabled = busy || (!playing && !canStart);
    key("skip").disabled = busy || (!playing && !canStart);
    key("restart").disabled = busy || !playing;
    key("lower").disabled = key("higher").disabled = busy || !playing;
    const current = np.now_playing || np.now_loading;
    const singer = current ? np.now_playing_user : np.next_user;
    const prefix = held ? "Party Break" : loading ? "Starting" : playing ?
      (np.is_paused ? "Paused" : "On stage") : waiting ? "Up next" : "Between songs";
    get(".remote-now").textContent = [prefix, singer, current || np.up_next].filter(Boolean).join(" · ");
    const level = Math.round(100 * (np.volume || 0));
    get("meter").value = level;
    get(".remote-volume b").textContent = level + "%";
    key("quieter").disabled = level <= 0;
    key("louder").disabled = level >= 100;
  }

  function status(data) {
    party = data;
    graphics?.status(data);
    const allowed = !!data?.remote;
    panel.hidden = !allowed;
    slot?.closest("#focus-slot")?.classList.toggle("has-remote", allowed);
    launch.querySelector("i").className = "ph ph-" + (data && !allowed ? "lock" : "television");
    access.hidden = allowed;
    retry.hidden = data !== null;
    if (!allowed) {
      report("");
      access.querySelector("p").textContent = data ?
        "The host has locked the TV remote. You can still control your own turn on Home." :
        data === null ? "Can’t reach the club. Check the party Wi-Fi." : "Connecting to the TV…";
      return;
    }
    get("[data-access]").textContent = data.shared ? "Shared" : data.host ? "Host" : "Open";
    get("#remote-video").hidden = !data.videos;
    key("clear_local").hidden = !data.host;
    key("wipe_preview").hidden = !data.wipe_ms;
    for (const option of panel.querySelectorAll("[data-wipe]")) {
      option.setAttribute("aria-pressed", String(Number(option.dataset.wipe) === data.wipe_ms));
    }
    const choices = get(".season-picker .buttons");
    if (!choices.childElementCount) {
      for (const [id, label] of Object.entries(data.seasons || {}).sort(([a],[b]) => Number(b==="off") - Number(a==="off"))) {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "button";
        option.dataset.season = id;
        option.textContent = label;
        choices.append(option);
      }
    }
    for (const option of choices.children) {
      const selected = option.dataset.season === data.season;
      option.setAttribute("aria-pressed", String(selected));
      option.classList.toggle("is-primary", selected);
    }
  }

  // Away from Home fetch access only while the remote is open. Ignore late
  // replies after closing, navigating, or receiving a newer permission change.
  async function check() {
    if (homePoll) return homePoll();
    if (!sheet.open) return;
    const id = ++revision;
    try {
      const data = await window.clubPartyCall("phone","status");
      if (revision === id) status(data);
    } catch {
      if (revision === id) status(null);
    }
  }
  function open(target) {
    if (!sheet.open) {
      opener = document.activeElement;
      if (slot) slot.style.minHeight = slot.offsetHeight + "px";
      sheet.append(panel);
      if (!slot) status(undefined);
      sheet.showModal();
      graphics?.open();
      sheet.scrollTop = 0;
      if (!slot || !party) check();
      if (!slot || !np) window.clubFamily.reloadTurn();
    }
    if (target && party?.remote) {
      const destination = document.getElementById(target);
      if (destination && panel.contains(destination)) {
        destination.tabIndex = -1;
        destination.focus({preventScroll:true});
        destination.scrollIntoView({block:"start"});
      }
    }
  }
  function dock() {
    if (sheet.open) return;
    graphics?.close();
    revision++;
    if (slot) {
      slot.append(panel);
      slot.style.minHeight = "";
    }
    if (opener?.isConnected) (panel.hidden ? launch : opener).focus({preventScroll:true});
    opener = null;
  }
  function mount(poll, signal) {
    revision++;
    slot = document.getElementById("home-remote");
    homePoll = poll;
    status(undefined);
    dock();
    signal.addEventListener("abort", () => {
      revision++;
      if (sheet.open) sheet.close();
      slot = homePoll = opener = null;
      sheet.append(panel);
      status(undefined);
    }, {once:true});
  }

  // Never retry a TV command automatically. A slow response may have arrived
  // after the song changed, or another phone may have already paused it.
  panel.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!button || button === expand || button.disabled || !party?.remote) return;
    let command = button.dataset.command;
    let label = button.textContent.trim();
    if (button.dataset.wipe) {
      command = "wipe:" + button.dataset.wipe;
      label = "Star transitions · " + label;
    } else if (button.dataset.season) {
      command = "season:" + button.dataset.season;
      label = "Seasonal decorations · " + label;
    } else if (button.classList.contains("little-star")) {
      const now = performance.now();
      taps = now - previousTap > 900 ? 1 : taps + 1;
      previousTap = now;
      if (taps !== 3) return;
      taps = 0;
      command = "visitor";
    }
    if (!command) return;
    const transport = ["play","skip","restart","higher","lower"].includes(command);
    if (transport && (busy || !np)) return;
    if (["skip","restart","higher","lower","clear_local"].includes(command) &&
        !confirm(label + " on the shared TV?")) return;
    // Honor any key the singer set before pressing Start on Home.
    const start = document.getElementById("start-song");
    if (command === "play" && !np.now_playing && start && start.closest("#focus-pending").style.display !== "none") {
      if (sheet.open) sheet.close();
      start.click();
      return;
    }
    const args = {command};
    if (transport) {
      args.turn = np.now_playing ?
        {id:np.playback_id, paused:!!np.is_paused} : {file:np.up_next_file, singer:np.next_user};
      busy = true;
      turn(np);
    }
    report("");
    button.disabled = true;
    try {
      await window.clubPartyCall("phone","remote",args);
      if (party?.remote && !["louder","quieter","play","skip"].includes(command))
        report(command === "visitor" ? "Keep an eye on the valley…" : label + " sent.", true);
      if (button.dataset.season || button.dataset.wipe) check();
    } catch (error) {
      report(error.message);
      if (transport) window.clubFamily.reloadTurn();
      check();
    } finally {
      button.disabled = false;
      if (transport) busy = false;
      if (np) turn(np);
    }
  });
  // Until the first turn snapshot arrives only the lobby effects are safe.
  for (const id of ["lower","higher","quieter","louder"]) key(id).disabled = true;
  launch.onclick = expand.onclick = () => open();
  sheet.querySelector("[data-close]").onclick = () => sheet.close();
  sheet.onclose = dock;
  retry.onclick = check;
  window.clubRemote = {mount, status, turn, open};
  $(() => {
    const refresh = () => { if (!slot && sheet.open) check(); };
    for (const event of ["connect","party_change","reels_change"]) window.socket?.on(event,refresh);
    window.socket?.on("family_remote",command => {
      if (/^(wipe|season|renderer):/.test(command)) refresh();
    });
    window.addEventListener("online",refresh);
    window.addEventListener("offline",() => {
      if (!slot && sheet.open) { revision++; status(null); }
    });
    document.addEventListener("visibilitychange",() => { if (!document.hidden) refresh(); });
  });
})();
