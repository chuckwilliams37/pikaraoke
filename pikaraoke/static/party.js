// TV mode mixes browser-local photos with host-approved guest submissions.
(() => {
  const root = document.getElementById("party");
  if (!root || new URLSearchParams(location.search).get("party") === "0") return;
  root.innerHTML = `
    <div class="club-sign"></div>
    <div class="portal" aria-hidden="true">${"<i></i>".repeat(12)}</div>
    <canvas class="band" aria-hidden="true" hidden></canvas>
    <div class="singer-cue" hidden></div>
    <img alt="" hidden>
    <section><small></small><strong></strong><p></p><em></em></section>`;
  root.querySelector(".club-sign").textContent = PikaraokeConfig.clubName || "";
  let summoned = false;
  const animate = window.makePartyScenes?.(root.querySelector(".band")) || (() => {});
  let skyFilm = null, graphics, sceneMode = -1;
  function detach(){
    if (root.classList.contains("in-concert")) window.concert?.(null);
    root.classList.remove("sky-film");
    animate(-1);
  }
  function setScene(mode) {
    graphics?.leave();
    sceneMode=mode;
    if (mode===8) {
      root.classList.remove("sky-film","outdoors");
      if (graphics?.orbit()) return;
      mode=sceneMode=0;
    }
    const theater = skyFilm && root.classList.contains("rolling") && root.classList.contains("lobby") && photo.hidden && !root.classList.contains("ceremony") && !root.hidden;
    if (theater && !document.hidden && mode!==-2) {
      if (!root.classList.contains("sky-film")) {
        animate(-1);
        root.classList.toggle("sky-film",!!window.concert?.(root,7,0,false,skyFilm));
        graphics?.state("idle");
      }
      return;
    }
    root.classList.remove("sky-film");
    if(mode===9 && graphics?.world(9,null))return;
    if(mode===9) mode=sceneMode=0;
    if (root.classList.contains("rolling")) mode = -1;
    root.classList.toggle("outdoors",mode>=3);
    if (mode < 0 || document.hidden) {
      detach();
      graphics?.state("idle");
    } else {
      const forced=summoned;
      const classic=()=>{
        const rendered=window.concert?.(root,mode,0,forced);
        animate(rendered ? -1 : mode % 3);
        graphics?.state(rendered?"stage":window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches?"reduced":"flat");
      };
      // The original visitor cast stays available on explicit requests.
      if(forced || !graphics?.world(mode,classic,{visitor:mode>=3 && mode<=5 && Math.random()<.24}))classic();
    }
  }
  root.addEventListener("club-webgl", event=>{
    if (root.hidden || document.hidden || graphics?.testing || root.classList.contains("orbit-live")) return;
    if (event.detail) setScene(sceneMode);
    else {
      animate(sceneMode<0 ? -1 : sceneMode%3);
      graphics?.state("flat");
    }
  });
  const share = document.getElementById("party-share");
  let queued = false, natureOnly = false, initialized = false;
  window.clubWipe?.speed?.(PikaraokeConfig.wipeMs);
  const photo = root.querySelector("img");
  const picker = document.createElement("input");
  picker.type = "file";
  picker.multiple = true;
  picker.accept = "image/jpeg,image/png,image/webp";
  let photos = [], titles = [], timer, lastFetch = -Infinity;
  let sceneNumber = 0, game = 0, round = 0, invitation = 0, next = "";
  let galleryRequest = 0;
  let guests = [], galleryTimer, guestIndex = 0, localIndex = 0, preferGuest = true;
  const api = window.pikaraokeConfig && window.pikaraokeConfig.basePath + "/api/selfies";

  const voice=api ? window.initClubEmcee?.(socket,root) : null;
  let scriptLanguage="en", waitingKey="", introduced=false;
  let show = null, index = -1, banter = [], joke = 0, voting = false;
  let stageRequest = 0, stageTimer, awaitingShow=false;

  function displayAward(announce=true) {
    const card = show.cards[index];
    const url = card.photo && api && api + "/" + card.photo;
    photo.hidden = !url;
    if (url) photo.src = url;
    else photo.removeAttribute("src");
    root.classList.add("ceremony");
    setScene(-2);
    root.dataset.scene = "prism";
    root.querySelector("small").textContent = "★  " + card.title + "  ★";
    root.querySelector("strong").textContent = card.name;
    root.querySelector("p").textContent = card.line;
    const units = card.lang==="es" ? [" canción • "," canciones • "] : [" song • "," songs • "];
    const songs = card.count ? card.count + units[card.count===1 ? 0 : 1] : "";
    root.querySelector("em").textContent = songs + (card.lang==="es" ? "Premios de la noche  " : "Tonight’s awards  ") + (index+1) + " / " + show.cards.length;
    if (announce) voice?.award(card);
  }

  // Change the scenery in place, even during a video, song or score. The next
  // stage poll also restores the selection after a TV reconnects.
  function setSeason(season) {
    document.documentElement.dataset.clubSeason = season;
    graphics?.season(season);
  }
  if (PikaraokeConfig.stageSeason) setSeason(PikaraokeConfig.stageSeason);
  const gameScreen = document.createElement("div");
  gameScreen.className="gn-screen";
  root.append(gameScreen);
  let gameId=null, lastWin=null, mutedByGame=false;
  function displayGame(g,transition=true) {
    const id=g?.id || null;
    if(id===gameId) return;
    // A tile selection changes the board id, but doesn't start a new game.
    if (transition && !!gameId!==!!id) window.clubWipe?.sting?.();
    const music=document.getElementById("background-music");
    if (music && mutedByGame) {music.muted=false;mutedByGame=false;}
    const starting=!gameId;
    gameId=id;
    root.classList.toggle("game-night",!!g);
    root.classList.toggle("gn-duo",!!g?.bilingual);
    gameScreen.replaceChildren();
    if (!g) return;
    if (starting) {
      voice?.stop();
      photo.hidden=true;
      root.classList.remove("ceremony");
      setScene(3+sceneNumber%3);
    }
    if (music && !music.muted && g.phase==="freeze") {
      music.muted=true;
      mutedByGame=true;
    }
    gameScreen.append(window.ClubGames.card(g));
    if (g.phase==="won" && g.stars%5===0 && id!==lastWin) {
      lastWin=id;
      window.LuckyShow?.cheer(root);
    }
  }
  function cue(data) {
    window.clubWipe?.speed?.(data.wipe_ms);
    if (data.season) setSeason(data.season);
    graphics?.configure(data);
    voice?.configure(data.voice);
    scriptLanguage=data.script_language || "en";
    const fresh = data.banter.length && data.banter.join("\n") !== banter.join("\n");
    if (fresh) joke = 0;
    banter = data.banter;
    voting = data.voting;
    const changed = data.show?.id !== show?.id;
    const previous = show?.cards[index];
    show = data.show;
    if (changed) index = -1;
    if (root.hidden) return;
    if (queued) {
      if (waitingKey && !introduced && data.voice?.enabled) {
        introduced=!!voice?.introduce(next);
      }
      return;
    }
    // Recheck permissions and the photo list before resuming a paused card.
    const resume=awaitingShow && show && index+1<show.cards.length;
    awaitingShow=false;
    const wasGame=!!gameId;
    displayGame(!data.game?.pause && !data.show && !data.voting ? data.game : null);
    if (gameId) return;
    if (changed || wasGame || resume) {
      if (show && graphics?.testing) graphics.leave();
      if (changed && show) window.clubWipe?.sting?.();
      clearInterval(timer);
      rotate();
      timer = setInterval(rotate, 10000);
    } else if (root.classList.contains("ceremony") && previous && previous.photo !== show.cards[index].photo) {
      displayAward(false);
    } else if (fresh && !show && !voting) {
      round += (3 - round % 3) % 3;
      clearInterval(timer);
      rotate();
      timer = setInterval(rotate, 10000);
    }
  }

  async function refreshStage() {
    if (!api || root.hidden) return;
    const version = ++stageRequest;
    try {
      const response = await fetch(window.pikaraokeConfig.basePath + "/api/party/stage",
        {signal: AbortSignal.timeout(2800)});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (version === stageRequest) cue(data);
    } catch {
      if (version === stageRequest) {
        voice?.stop();
        cue({show:null, banter:[], voting:false});
      }
    }
  }

  async function refreshGuests() {
    if (!api || root.hidden) return;
    const version = ++galleryRequest;
    const previous = guests;
    try {
      const response = await fetch(api, {signal: AbortSignal.timeout(4500)});
      if (!response.ok) throw Error();
      const data = await response.json();
      if (version !== galleryRequest) return;
      if (share) share.hidden = !data.enabled;
      guests = data.approved.map(id => api + "/" + id);
    } catch {
      if (version !== galleryRequest) return;
      if (share) share.hidden = true;
      guests = [];
    }
    const current = photo.getAttribute("src");
    if (!root.classList.contains("ceremony") && previous.includes(current) && !guests.includes(current)) {
      photo.removeAttribute("src");
      if (!root.hidden && !root.classList.contains("ceremony")) rotate();
    }
    if (!previous.length && guests.length) preferGuest = true;
  }
  const invites = [
    "The spotlight saved you a seat.",
    "Your air guitar is tuned and ready.",
    "The disco ball requests your presence.",
    "Take your time. The fans are practicing their wave.",
    "Bring a friend for the big finish!",
    "Your imaginary tour bus just pulled up."
  ];
  const games = [
    ["Duet roulette", "Pick a partner", "One takes the verses. Both take the chorus."],
    ["Crowd challenge", "Air guitar solo", "Five seconds. Go for the big finish."],
    ["Open mic", "Sing your favorite", "Pick a song you know by heart."],
    ["Team effort", "Backing band", "Who’s on air drums? Who’s on jazz hands?"]
  ];

  async function refreshTitles() {
    if (performance.now() - lastFetch < 60000) return;
    lastFetch = performance.now();
    try {
      const response = await fetch(PikaraokeConfig.ideasUrl, {signal: AbortSignal.timeout(5000)});
      if (response.ok) titles = await response.json();
    } catch {
      // Keep the stage running with local prompts when the server is offline.
      titles = [];
    }
  }

  function rotate() {
    if (gameId || graphics?.testing) return;
    voice?.stop();
    if (!queued && !awaitingShow && show && index + 1 < show.cards.length) {
      index++;
      displayAward();
      return;
    }
    root.classList.remove("ceremony");
    root.querySelector("em").textContent = "";
    refreshTitles();
    const turn = round++;
    const memory = !summoned && (photos.length || guests.length) && turn % 3 === 2;
    const idea = titles.length && turn % 3 === 1;
    let lines, speak;
    if (memory) {
      const guest = guests.length && (preferGuest || !photos.length);
      preferGuest = !guest;
      photo.src = guest ? guests[guestIndex++ % guests.length] : photos[localIndex++ % photos.length];
      lines = guest
        ? ["Party selfies", "Album cover", "What would you call this band?"]
        : ["Photo break", "Name the soundtrack", "What song goes with this moment?"];
    } else if (next) {
      const remark = banter.length && invitation % 2 === 0
        ? banter[joke++ % banter.length] : invites[invitation % invites.length];
      invitation++;
      lines = ["Next on stage", next, remark];
    } else if (voting && turn % 2 === 0) {
      lines = ["Audience vote", "Air guitar showdown", "Open Backstage on your phone to perform or vote."];
    } else if (banter.length && turn % 3 === 0) {
      const n=joke++ % banter.length;
      speak=scriptLanguage==="duo" ? (n%2 ? "es" : "en") : scriptLanguage;
      lines = [speak==="es"?"Tu presentador":"Your emcee", speak==="es"?"Prueba de sonido":"Mic check", banter[n]];
    } else if (idea) {
      lines = ["From the songbook", titles.pop(), "Who wants the first verse?"];
    } else {
      lines = games[game++ % games.length];
    }
    photo.hidden = !memory;
    const worlds=[6,3,0,7,4,1,5,2];
    const scenes = natureOnly ? [3,4,5] : !graphics || queued ? worlds :
      graphics.mode==="blood" ? worlds.flatMap(world=>[world,8]) : [...worlds,8];
    setScene(memory ? -1 : summoned ? 3+sceneNumber++%3 : scenes[sceneNumber++ % scenes.length]);
    summoned=false;
    root.dataset.scene = ["orbit", "tunnel", "prism"][turn % 3];
    root.querySelector("small").textContent = lines[0];
    root.querySelector("strong").textContent = lines[1];
    root.querySelector("p").textContent = lines[2];
    if(speak) voice?.joke(lines[2],speak);
  }

  function clearPhotos() {
    if (!root.classList.contains("ceremony")) photo.removeAttribute("src");
    photos.forEach(url => URL.revokeObjectURL(url));
    photos = [];
    picker.value = "";
    if (!root.hidden && !root.classList.contains("ceremony")) rotate();
  }
  picker.onchange = () => {
    const files = Array.from(picker.files).filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
    clearPhotos();
    photos = files.map(f => URL.createObjectURL(f));
    if (photos.length && !root.hidden && !root.classList.contains("ceremony")) {
      round = 2;
      rotate();
    }
  };
  document.addEventListener("keydown", e => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.repeat || e.key.toLowerCase() !== "p") return;
    if (e.shiftKey) clearPhotos();
    else picker.click();
  });

  function reelScene(playing,film) {
    skyFilm = film;
    if (!playing && root.classList.contains("sky-film")) setScene(-2);
    if (playing) setScene(-1);
    else if (!root.hidden && !queued && photo.hidden && !root.classList.contains("ceremony")) setScene(3 + sceneNumber % 3);
  }
  const reelCommand = api && window.startReels?.(root,reelScene,socket);
  if(api) {
    let refresh;
    socket.on("gallery_change",()=>{
      clearTimeout(refresh);
      refresh=setTimeout(()=>{
        refreshGuests();
        if(show) refreshStage();
      },120);
    });
    socket.on("connect",()=>{refreshGuests();refreshStage();});
  }
  if (api && window.createClubGraphics) {
    const idle=()=>!root.hidden && !queued && !gameId && root.classList.contains("lobby") &&
      !root.matches(".ceremony,.rolling,.game-night") && photo.hidden;
    graphics=window.createClubGraphics({
      root, socket, base:window.pikaraokeConfig.basePath, idle, detach,
      preview(scene){
        clearInterval(timer);
        setScene(scene);
        timer=setInterval(rotate,10000);
      },
      resume(){if(!root.hidden) setScene(sceneMode>=8?0:sceneMode);}
    });
    graphics.configure(PikaraokeConfig.graphicsPreferences);
    socket.on("graphics_preferences",data=>{
      stageRequest++;
      graphics.configure(data,true);
    });
    window.clubScoreStage=graphics.score;
  }
  window.partyStage = {
    refreshStage,
    emceeUpdate(stop) {
      if(stop) {
        voice?.stop();voice?.configure(null);
      }
      refreshStage();
    },
    ...(api ? {} : {preview: cue, reelScene}),
    remote(command) {
      if (command.startsWith("renderer:")) {
        stageRequest++;
        const [,mode,scene]=command.split(":");
        graphics?.select(mode,true,Number(scene??8));
        return;
      }
      if (command.startsWith("wipe:")) {
        stageRequest++;
        window.clubWipe?.speed?.(Number(command.slice(5)));
        return;
      }
      if (command==="wipe_preview") {
        if (!root.hidden && !gameId && !root.classList.contains("wiping")) window.clubWipe?.sting?.(true);
        return;
      }
      if (command.startsWith("season:")) {
        stageRequest++; // Ignore any poll started before this live selection.
        setSeason(command.slice(7));
        return;
      }
      if (gameId && ["next","visitor","photos","nature","mix"].includes(command)) return;
      if (reelCommand) reelCommand(command);
      if (command === "clear_local") {
        clearPhotos();
        return;
      }
      if (command === "nature" || command === "mix") {
        natureOnly = command === "nature";
        sceneNumber = natureOnly ? 0 : 1;
        command = "next";
      }
      if (root.hidden || root.classList.contains("ceremony")) return;
      if (command === "visitor") {
        if (queued) return;
        summoned=true;
        command="next";
      }
      if (command === "cheer") {
        window.LuckyShow?.cheer(root);
        return;
      }
      if (command === "photos" && (photos.length || guests.length)) {
        round += (2 - round % 3 + 3) % 3;
      } else if (command !== "next") return;
      clearInterval(timer);
      rotate();
      timer = setInterval(rotate, 10000);
    },
    update(state, hidden) {
      const visible = !(hidden || state.now_playing || state.now_loading || state.now_playing_url);
      // A held queue stays visible in Up next, but yields the stage to games.
      const onBreak = visible && !!state.party_break;
      root.classList.toggle("on-break",onBreak);
      const pending = !state.party_break && !!state.up_next;
      const singer = pending && state.next_user || "";
      if (initialized && !hidden) {
        const entering = visible && (root.hidden || queued !== pending);
        const loading = !root.hidden && state.now_loading && !state.now_playing_url;
        if (entering || loading) window.clubWipe?.sting?.();
      }
      initialized = true;
      const prompt=root.querySelector(".singer-cue");
      prompt.hidden = !visible || (!onBreak && !pending);
      prompt.textContent = onBreak ? "Party Break  •  En pausa" : state.autoplay === false ?
        "Ready, "+(singer || "singer")+"? Tap Start on Home" :
        "Starting soon  •  "+(singer || state.up_next || "");
      // Short autoplay countdowns stay silent. Manual starts leave time for
      // a single introduction, even if the same singer has consecutive turns.
      const key=visible && pending && state.autoplay===false ?
        JSON.stringify([state.up_next_file || state.up_next,singer]) : "";
      if (key!==waitingKey) {waitingKey=key;introduced=false;voice?.stop();}
      if (visible === !root.hidden && singer === next && queued === pending) return;
      voice?.stop();
      queued = pending;
      if (api && (!visible || queued)) awaitingShow=true;
      if (!visible || queued) displayGame(null,false);
      root.classList.toggle("lobby", visible && !queued);
      next = singer;
      clearInterval(timer);
      clearInterval(galleryTimer);
      clearInterval(stageTimer);
      stageRequest++;
      if (root.classList.contains("ceremony")) {
        index--;
        root.classList.remove("ceremony");
      }
      root.hidden = !visible;
      if (!visible) {
        voice?.configure(null);
        banter=[];
        setScene(-1);
        galleryRequest++;
        guests = [];
        photo.removeAttribute("src");
      }
      if (visible) {
        refreshGuests();
        refreshStage();
        if (api) stageTimer = setInterval(refreshStage, 3000);
        if (api) galleryTimer = setInterval(refreshGuests, 5000);
        if (queued && graphics?.testing) graphics.leave();
        if (next && round % 3 === 2) round++;
        rotate();
        timer = setInterval(rotate, 10000);
      }
    }
  };
})();
