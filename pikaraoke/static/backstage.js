window.initBackstage = function () {
  const root = document.getElementById("party-tools");
  const actor = getUserCookie() || "";
  const part = name => root.querySelector(`[data-part="${name}"]`);
  const api = window.pikaraokeConfig.basePath + "/api/";
  const message = text => { part("status").textContent = text; };
  const element = (tag, text, cls = "mb-2") => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  };
  function button(label, callback, primary = false) {
    const node = element("button", label, "button mr-2 mb-2" + (primary ? " is-primary" : ""));
    node.type = "button";
    node.onclick = async () => {
      node.disabled = true;
      try { await callback(); }
      catch (error) { message(error.message); }
      finally { node.disabled = false; }
    };
    return node;
  }

  async function call(endpoint, action, data = {}) {
    let response, result;
    try {
      response = await fetch(api + "party/" + endpoint, {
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
  }

  async function act(action, data = {}, success = "", host = false) {
    await call(host ? "host" : "phone", action, data);
    message(success);
    if (host && ["contest","finish","close"].includes(action)) clearDraft();
    await refresh();
  }
  function hostButton(label, action, success) {
    return button(label, () => act(action, {}, success, true));
  }
  function clearDraft() {
    part("script").replaceChildren();
    part("script").hidden = true;
    document.getElementById("phone-guide")?.update?.({draft:false});
  }

  const booth=part("voice");
  const setting=name=>booth.querySelector('[name="'+name+'"]');
  const notice=booth.querySelector("[role=status]");
  let saved="";
  function options() {
    return {style:setting("style").value,language:setting("language").value,
      volume:Number(setting("volume").value),names:setting("names").checked,
      enabled:setting("enabled").checked};
  }
  function renderVoice(s) {
    booth.hidden=!s.host || !s.active;
    if (booth.hidden) { saved=""; notice.textContent=""; return; }
    const prefs=JSON.stringify(s.voice);
    if (saved!==prefs) {
      for (const [key,value] of Object.entries(s.voice)) {
        const input=setting(key);
        if (typeof value==="boolean") input.checked=value;
        else input.value=value;
      }
      booth.querySelector("output").value=s.voice.volume+"%";
      booth.querySelector("strong").textContent=s.voice.enabled?"On":"Off";
      saved=prefs;
    }
    const screen=s.speaker;
    if(screen?.status==="tested" && notice.textContent.startsWith("Test requested")) notice.textContent="";
    const languages=[screen?.en?"English":"",screen?.es?"Español":""].filter(Boolean);
    const feedback={blocked:"Voice blocked. Click the TV once and retry.",missing:"Install the selected language on the TV.",
      busy:"Wait for an empty, visible stage.",tested:"Voice test finished."};
    booth.querySelector("[data-speaker]").textContent=!screen?"Waiting for a visible party TV.":
      !languages.length?"No local voice reported. The TV will keep showing text.":
      "TV voices · "+languages.join(" + ")+". "+(feedback[screen.status]||"");
  }
  booth.oninput=()=>{
    booth.querySelector("output").value=setting("volume").value+"%";
    notice.textContent="Apply settings before drafting a new script.";
  };
  for (const control of booth.querySelectorAll("[data-voice]")) {
    control.onclick=async()=>{
      const action=control.dataset.voice;
      control.disabled=true;
      try {
        await call("host",action,{options:options()});
        if(action==="silence") {saved="";setting("enabled").checked=false;}
        notice.textContent=action==="voice_test"?"Test requested. Listen on the TV.":action==="silence"?
          "Emcee muted. Text stays on.":"Saved for this Backstage session.";
        await refresh();
      } catch(e) {notice.textContent=e.message;}
      finally { control.disabled=false; }
    };
  }
  async function preview(source) {
    const live=JSON.parse(saved);
    if (live.language!==setting("language").value || live.style!==setting("style").value) {
      booth.open=true;
      message("Apply your emcee settings before drafting.");
      return;
    }
    message(source==="draft"?"Preparing tonight’s awards…":"Writing jokes…");
    const draft = await call("host",source);
    if(!root.isConnected || root.hidden || booth.hidden) return;
    const box = part("script");
    const copy = element("textarea", "", "textarea mb-3");
    copy.value = draft.banter.join("\n");
    copy.rows = 6;
    copy.setAttribute("aria-label", "Emcee jokes");
    box.hidden = false;
    box.replaceChildren(element("h4", "Review before airing"), element("p",
      "One lobby joke per line. Edit anything you wouldn’t want on the TV."+
      (draft.language==="duo"?" Alternate English and Spanish, starting with English.":"")), copy);
    const recap=element("textarea","","textarea mb-3");
    recap.maxLength=120;
    recap.rows=2;
    recap.value=draft.recap;
    recap.setAttribute("aria-label","Optional final recap");
    box.append(button("Suggest a song",async()=>{
      const lines=copy.value.split("\n").map(s=>s.trim()).filter(Boolean);
      const index=Math.min(9,lines.length);
      if (lines.length>=10 && !confirm("Replace the last line with a song suggestion?")) return;
      const result=await call("host","suggest",{id:draft.id,index});
      if (!result.idea) {message("No songs indexed yet.");return;}
      lines[index]=result.idea;
      copy.value=lines.join("\n");
      copy.scrollTop=copy.scrollHeight;
      message("Check the suggested title before publishing.");
    }));
    const publish = action => act(action, {
      id: draft.id, recap:recap.value, banter: copy.value.split("\n").map(s => s.trim()).filter(Boolean),
      edits: edits.map(({line, photo}) => ({line:line.value, photo:photo.value}))
    }, action === "start" ? "Awards cued for the empty stage." : "Emcee is live.", true);
    const edits = [];
    box.append(button("Publish lobby jokes", () => publish("publish"), true));
    if (!draft.cards.length) {
      box.append(element("p", "Finish a song or an air guitar vote to unlock awards."));
    } else {
      box.append(element("h4", "Tonight’s awards"), element("p",
        "Match a numbered, approved photo to each prize with permission. Leave blank to skip."));
      const strip = element("div", "", "is-flex is-flex-wrap-wrap");
      draft.photos.forEach((id, i) => {
        const item = element("div", "", "mr-2 mb-2 has-text-centered");
        const image = new Image();
        image.src = api + "selfies/" + id;
        image.style.cssText = "width:80px;height:80px;object-fit:contain;display:block";
        item.append(image, String(i+1));
        strip.append(item);
      });
      box.append(strip);
      for (const card of draft.cards) {
        const line = element("textarea", "", "textarea mb-1");
        line.rows = 2;
        line.maxLength = 120;
        line.value = card.line;
        line.setAttribute("aria-label", card.name + " punchline");
        const photo = element("select", "", "input mb-3");
        photo.setAttribute("aria-label", card.name + " photo");
        photo.add(new Option("No photo", ""));
        draft.photos.forEach((id, i) => photo.add(new Option("Photo " + (i+1), id)));
        edits.push({line, photo});
        box.append(element("strong", card.name + " · " + card.title), line, photo);
      }
      box.append(element("strong","Final recap · clear to omit"),recap);
      box.append(button("Air jokes & start awards", () => publish("start"), true));
    }
    box.append(button("Discard draft", clearDraft));
    document.getElementById("phone-guide")?.update?.({draft:true});
    message("Draft ready. Nothing new is live yet.");
  }

  const remote = document.getElementById("tv-remote");
  const speeds=remote.querySelectorAll("[data-wipe]");
  for(const option of speeds) {
    option.onclick=async()=>{
      const status=remote.querySelector("[role=status]");
      try {
        await call("phone","remote",{command:"wipe:"+option.dataset.wipe});
        status.textContent="Star transitions · "+option.textContent;
        await refresh();
      } catch(error) {status.textContent=error.message;}
    };
  }
  let taps = 0, previousTap = 0;
  remote.querySelector(".little-star").onclick = async () => {
    const now = performance.now();
    taps = now - previousTap > 900 ? 1 : taps + 1;
    previousTap = now;
    if (taps !== 3) return;
    taps = 0;
    try {
      await call("phone","remote",{command:"visitor"});
      remote.querySelector("[role=status]").textContent = "Keep an eye on the valley…";
    } catch { message("Try again when the stage is free."); }
  };
  function renderRemote(s) {
    remote.hidden = !s.remote;
    for (const option of speeds) {
      option.setAttribute("aria-pressed",String(Number(option.dataset.wipe)===s.wipe_ms));
    }
    const choices = remote.querySelector(".season-picker .buttons");
    if (!choices.childElementCount) {
      for (const [id,label] of Object.entries(s.seasons || {}).sort(([a],[b]) => Number(b==="off") - Number(a==="off"))) {
        const option = button(label, async () => {
          const status = remote.querySelector("[role=status]");
          try {
            await call("phone","remote",{command:"season:"+id});
            status.textContent = "Seasonal decorations · " + label;
            await refresh();
          } catch (error) { status.textContent = error.message; }
        });
        option.className = "button";
        option.dataset.season = id;
        choices.append(option);
      }
    }
    for (const option of choices.children) {
      const selected = option.dataset.season === s.season;
      option.setAttribute("aria-pressed", String(selected));
      option.classList.toggle("is-primary", selected);
    }
    const grid = remote.querySelector(".remote-grid");
    const flags = [s.host,s.videos,s.wipe_ms===0].join("-");
    if (grid.dataset.host === flags) return;
    grid.dataset.host = flags;
    const report = remote.querySelector("[role=status]");
    grid.replaceChildren();
    const actions = [
      ["play","Play / pause","play-pause"],
      ["restart","Restart","arrow-counter-clockwise"],
      ["skip","Skip","skip-forward"],
      ["quieter","Volume −","speaker-low"],
      ["louder","Volume +","speaker-high"],
      ["music","Music on / off","music-notes"],
      ["lower","Key −","music-notes-minus"],
      ["higher","Key +","music-notes-plus"],
      ["score","Points on / off","trophy"],
      ["wipe_preview","Preview transition","shooting-star"],
      ["wake","Wake screen","monitor-arrow-up"],
      ["next","Next scene","slideshow"],
      ["photos","Show a photo","images"],
      ["nature","Nature only","mountains"],
      ["mix","All scenes","shuffle"],
      ["reel_next","Next video","film-strip"],
      ["reel_full","Video full / back","corners-out"],
      ["reel_pause","Pause / resume video","pause-circle"],
      ["cheer","Fireworks","confetti"],
      ["jazz","Lounge jazz","piano-keys"],
      ["bossa","Bossa nova","guitar"],
      ["rotate_music","Shuffle music","shuffle"]
    ];
    if (s.host) actions.push(["clear_local","Clear TV photos","trash"]);
    for (const [command,label,icon] of actions) {
      if (!s.wipe_ms && command==="wipe_preview") continue;
      if (!s.videos && command.startsWith("reel_")) continue;
      const control = button(label,async () => {
        if (["skip","restart","higher","lower","clear_local"].includes(command) &&
            !confirm(label + " on the shared TV?")) return;
        try {
          await call("phone","remote",{command});
          report.textContent = label + " sent.";
        } catch (error) { report.textContent = error.message; }
      }, command==="play" || command==="cheer");
      const glyph = element("i", "", "ph ph-" + icon);
      glyph.setAttribute("aria-hidden", "true");
      control.prepend(glyph);
      control.dataset.command = command;
      grid.append(control);
    }
  }

  const aux=document.getElementById("aux-check");
  const testOutput=aux.querySelector("button");
  const feedback=aux.querySelector("[role=status]");
  let testing=false, auxBusy=false, auxSong=false;
  function soundCheckState() {
    testOutput.disabled=testing || auxBusy || auxSong;
    if(auxBusy || auxSong) feedback.textContent="Wait for a break between songs and activities.";
    else if(!testing && (!feedback.textContent || feedback.textContent.startsWith("Wait for a break"))) {
      feedback.textContent="Listen at the karaoke machine. This test uses no mic.";
    }
  }
  testOutput.onclick=async()=>{
    if(testing || aux.hidden || auxBusy || auxSong) return;
    testing=true;
    feedback.textContent="Checking the Mac player…";
    soundCheckState();
    try {
      await call("host","soundcheck");
      feedback.textContent="The Mac started playback. If you heard applause from the machine, try speaking into each mic while a song plays.";
    } catch(error) {feedback.textContent=error.message;}
    finally {testing=false;soundCheckState();}
  };
  function renderSoundCheck(s) {
    aux.hidden=!s.host;
    if(aux.hidden) return;
    auxBusy=!!(s.showing || s.voting || s.game);
    auxSong=!!(window.lastNp?.now_playing || window.lastNp?.now_loading);
    aux.querySelector("[data-aux-routing]").textContent=s.passthrough ?
      "Mic passthrough is enabled. For AUX only, relaunch without --enable-mic-passthrough." :
      s.geek.enabled ? "Geek Mode is offered. AUX sends no vocals back to the Mac. Turn off Geek Mode below for output only." :
      "Output only · Geek Mode and mic passthrough are off.";
    soundCheckState();
  }

  const geek = window.initGeekPhone(call, () => refresh().catch(()=>{}));
  function renderHost(s) {
    const admin = part("admin");
    admin.replaceChildren();
    if (!s.host) return;
    if (!s.active) {
      admin.append(element("p","Open Backstage to share the TV remote or open locked to lead. Both allow silent audience reactions. Pause them in Party readiness."),
        hostButton("Open Backstage", "open", "Guests can now join and use the remote."),
        hostButton("Open with remote locked", "open_locked", "Guests can join. You control the TV."));
      return;
    }
    admin.append(element("h4", "Host desk"),
      s.shared ? hostButton("Lock remote", "lock", "Only the host has the remote.")
        : hostButton("Share remote", "share", "All connected phones have the remote."),
      s.voting ? hostButton("Finish voting", "finish", "Round closed. Preview the awards.")
        : hostButton("Start air guitar round", "contest", "Ask guests to join and volunteer."),
      button("Preview local script", () => preview("draft")));
    admin.append(element("p", "Geek Mode · " + (s.geek.ready ? "Local TV ready." : "Open the TV locally on the Mac.") +
      " AUX only sends music out. Geek Mode uses the Mac browser’s input, which may pick up the whole room. Offer it for a separate vocal feed. Each solo singer opts in."),
      s.geek.enabled ? hostButton("Turn off Geek Mode", "geek_off", "Geek Mode closed.")
        : hostButton("Offer Geek Mode", "geek_on", "Singers can opt in on the phone that queued their solo."));
    if(s.chatgpt) {
      const usage=element("a","Manage usage");
      usage.href="https://chatgpt.com/settings/usage";
      usage.target="_blank";
      usage.rel="noopener noreferrer";
      const plan=element("p","Using ChatGPT plan · ");
      plan.append(usage);
      admin.append(plan,button("Draft with ChatGPT",()=>preview("chatgpt")));
    }
    if (s.ai) {
      admin.append(button("Draft with API credits", () => preview("ai")));
    }
    if (s.ai || s.chatgpt) {
      admin.append(element("p","AI drafts send only award categories and counts with the writing instructions. One draft per minute. Review before publishing."));
    } else admin.append(element("p", "Optional AI drafts · Run Connect ChatGPT on the Mac or set OPENAI_API_KEY on the server. Local scripts and speech work without either."));
    if (s.showing) admin.append(hostButton("Clear awards", "stop", "Awards cleared."));
    admin.append(button("Close Backstage", () => {
      if (confirm("End voting, invitations, emcee and awards for everyone?")) return act("close", {}, "", true);
    }));
  }

  const live = window.ClubLive.phone(call, refresh);
  window.clubLivePhone = live;
  const renderGame = window.ClubGames.phone(document.getElementById("game-night"), async fields => {
    try { return await call("phone", "game", fields); }
    finally { await refresh(); }
  });
  function render(s) {
    live.update(s);
    renderGame(s);
    const duets = s.duets || [];
    if (JSON.stringify(duets)!==JSON.stringify(window.clubDuets||[])) {
      window.clubDuets=duets;
      if (typeof lastNp!=="undefined" && lastNp) handleNowPlaying(lastNp);
    }
    renderRemote(s);
    window.clubFamily?.status(s);
    root.hidden = !s.host && !s.active;
    if (!s.host || !s.active) clearDraft();
    renderVoice(s);
    renderSoundCheck(s);
    renderHost(s);
    const join = part("join"), inbox = part("inbox"), contest = part("contest");
    join.replaceChildren();
    inbox.replaceChildren();
    contest.replaceChildren();
    part("invite").hidden = true;
    root.querySelector("summary").textContent = "Backstage" +
      (s.inbox?.length ? " · " + s.inbox.length + " invitation(s)" : "") +
      (s.voting ? " · Air guitar live" : "");
    if (!s.active) return;
    if (s.winners.length) contest.append(element("h4", "Air Guitar Hero · " + s.winners.join(" & ")));
    const family=window.clubFamily?.names() || [];
    if (family.length>1 && actor) {
      join.append(button("Join all "+family.length+" singers",()=>{
        if (confirm("Show these stage names to everyone in Backstage? "+family.join(", ")))
          return act("join_family",{names:family},"Family joined! Tap a name above to switch.");
      }));
      for(const [who,count] of Object.entries(s.family_inbox||{})){
        if(who!==actor) join.append(element("p",who+" has "+count+" invitation(s). Tap their name above to answer."));
      }
    }
    if (!s.joined) {
      join.append(element("p", "Share your singer name with the room to vote and receive invitations. Keep Home open to stay connected."),
        actor ? button("Join the party", () => act("join"), true) :
          button("Choose a singer first", () => window.clubFamily.open(), true));
      return;
    }
    join.append(element("h4", "Playing as " + s.name), button("Leave roster", () => act("leave")));
    for (const invite of s.inbox) {
      inbox.append(element("p", invite.sender + (invite.duet ? " wants a duet on " : " nominates you for ") + invite.title),
        button("Accept & queue for "+s.name, () => act("accept", {id:invite.id}, "Added to queue!"), true),
        button("Pass", () => act("decline", {id:invite.id}, "Passed privately.")));
    }
    const person = part("person"), previous = person.value;
    person.replaceChildren(new Option("Choose a guest", ""));
    for (const [id, name] of Object.entries(s.others)) person.add(new Option(name, id));
    if (s.others[previous]) person.value = previous;
    if (person.length > 1) part("invite").hidden = false;
    else join.append(element("p", "Waiting for another guest to join…"));
    if (s.voting) {
      contest.append(element("h4", "Air guitar showdown"),
        element("p", "Play an imaginary solo, then vote for your favorite. One vote per singer."));
      if (!s.entered) contest.append(button("I’ll perform", () => act("enter")));
      if (s.voted) contest.append(element("p", "Vote locked in!"));
      else for (const [id,name] of Object.entries(s.entrants)) {
        contest.append(button("Vote for " + name, () => act("vote", {id})));
      }
    }
  }

  let offerGeek=false, hasGame=false, lastTurn;
  let previous, generation = 0, pending, retry, failures=0;
  const connection=document.querySelector("#phone-guide [data-connection]");
  async function refresh() {
    clearTimeout(pending);
    const id = ++generation;
    let data;
    try { data=await call("phone","status"); }
    catch(error) {
      if(id===generation && root.isConnected) offline();
      throw error;
    }
    if (id !== generation || !root.isConnected) return;
    failures=0;
    clearTimeout(retry);
    connection.hidden=true;
    offerGeek=!!data.geek?.enabled;
    hasGame=!!data.game;
    geek(data.geek);
    const signature = JSON.stringify(data);
    if (signature !== previous) render(data);
    document.getElementById("phone-guide")?.update?.({party:data,offline:false});
    previous = signature;
  }
  part("search").onsubmit = async event => {
    event.preventDefault();
    const songs = part("songs");
    songs.replaceChildren();
    try {
      const result = await call("phone", "find", {query:part("search").querySelector("input").value});
      for (const [id,title] of Object.entries(result.matches)) songs.add(new Option(title,id));
      message(songs.length ? "" : "No matching songs in the library.");
    } catch (error) { message(error.message); }
  };
  function invite(duet) {
    return act("invite", {id:part("person").value, song:part("songs").value, duet}, "Invitation sent.");
  }
  part("send").append(button("Nominate", () => invite(false)), button("Ask for duet", () => invite(true)));
  // Retry only status reads. Never replay a command, vote or paid draft.
  function offline(){
    if (!root.isConnected) return;
    previous=null;
    live.update(null);
    remote.hidden=true;
    document.getElementById("game-night").hidden=true;
    root.hidden=true;
    connection.hidden=false;
    document.getElementById("phone-guide")?.update?.({party:null,offline:true});
    clearTimeout(retry);
    retry=setTimeout(poll,Math.min(15000,1000*2**Math.min(failures++,4)));
  }
  function poll(){
    if(root.isConnected) refresh().catch(()=>{});
  }
  function schedule(){
    if (!root.isConnected) return;
    clearTimeout(pending);
    pending=setTimeout(poll,90);
  }
  connection.querySelector("button").onclick=poll;
  const signal=window.pageSignal();
  window.addEventListener("online",schedule,{signal});
  window.addEventListener("offline",()=>{generation++;offline();},{signal});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden) schedule();},{signal});
  for (const event of ["connect","family_game","emcee_update","party_change","reels_change","preferences_update","preferences_reset","sync_finished","song_downloaded","alerts"]) {
    window.onPageSocket(event,schedule);
  }
  window.onPageSocket("family_remote",command=>{
    if(command.startsWith("wipe:") || command.startsWith("season:")) schedule();
  });
  window.onPageSocket("now_playing",np=>{
    auxSong=!!(np.now_playing || np.now_loading);
    soundCheckState();
    const turn=JSON.stringify([np.playback_id,np.now_playing_user]);
    if (live.hostOpen() || hasGame || (offerGeek && lastTurn!==turn)) schedule();
    lastTurn=turn;
  });
  poll();
  const timer = setInterval(() => {
    if (!document.hidden && !failures) poll();
  }, 12000);
  signal.addEventListener("abort",()=>{
    generation++;
    clearTimeout(pending);
    clearTimeout(retry);
    clearInterval(timer);
    if(window.clubLivePhone===live) window.clubLivePhone=null;
  },{once:true});
};
