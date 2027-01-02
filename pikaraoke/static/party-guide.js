// Use the same live data as Home. Read action labels after the panels render
// so new remote buttons, games, host actions and script options are searchable.
window.initPartyGuide = () => {
  const panel=document.getElementById("phone-guide");
  const body=panel.querySelector("section");
  const search=panel.querySelector("input[type=search]");
  const note=panel.querySelector("[role=status]");
  const labels=selector=>Array.from(document.querySelectorAll(selector),el=>el.textContent.trim());
  const normalize=text=>text.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
  function filter(){
    const words=normalize(search?.value || "").trim().split(/\s+/);
    let count=0;
    for(const row of body.children){
      const text=normalize(row.textContent);
      row.hidden=!words.every(word=>text.includes(word));
      if(!row.hidden) count++;
    }
    if(note) note.textContent=count ? "Tap a row to open its controls." :
      "No matching options right now. Clear your search to see everything.";
  }
  if(search) search.oninput=filter;
  function jump(target){
    const dest=document.getElementById(target);
    if(!dest || dest.closest("[hidden]")) return;
    if(dest.closest("#tv-remote") && window.clubRemote) {
      if (target==="graphics-panel") {
        const details=dest.querySelector("details");
        if (details && !details.hidden) details.open=true;
      }
      window.clubRemote.open(target==="tv-remote" ? null : target);
      return;
    }
    if(target==="browse" || target==="settings" || target==="transfer-progress") {dest.click();return;}
    if(target==="family-strip") {dest.querySelector("#family-select").click();return;}
    for(let el=dest;el;el=el.parentElement) if(el.tagName==="DETAILS") el.open=true;
    const focus=dest.tagName==="DETAILS"?dest.querySelector("summary"):dest;
    if(focus.tagName!=="SUMMARY" && !focus.hasAttribute("tabindex")) focus.tabIndex=-1;
    focus.focus({preventScroll:true});
    dest.scrollIntoView({block:"start"});
  }
  function item(icon,title,text,target,choices=[]){
    const row=document.createElement(target?"button":"div");
    if(target) {
      row.type="button";
      row.onclick=()=>jump(target);
    }
    const mark=document.createElement("i"), copy=document.createElement("span");
    mark.className="ph ph-"+icon;
    mark.setAttribute("aria-hidden","true");
    const heading=document.createElement("b");
    heading.textContent=title;
    copy.append(heading,document.createTextNode(" "+text));
    if(choices.length) {
      const list=document.createElement("em");
      list.textContent=" "+choices.join(" · ");
      copy.append(list);
    }
    row.append(mark,copy);
    if(target) row.append(document.createTextNode("›"));
    body.append(row);
  }

  function games(party){
    const game=party.game;
    if(!game && !party.remote) return;
    const kinds=window.ClubGames?.kinds || {};
    if(!game) {
      item("game-controller","Family Game Night","Pick English + Español or Challenge. Play with an empty queue or during Party Break. Five stars earn fireworks.",
        "game-night",Object.values(kinds).map(([,en,es])=>en+" / "+es));
      return;
    }
    const title=kinds[game.kind]?.slice(1).join(" / ") || "Family Game Night";
    if(game.kind==="wheel"){
      item("pinwheel",title,(game.pause?"Waiting for a break. ":"")+
        "Choose Selected singer to volunteer on a shared phone. Names appear on TV. Pass anytime. No song is added.",
        "game-night",labels("#game-night [data-move]"));
      return;
    }
    const paused={song:"Wait for an empty queue or Party Break.",vote:"Wait for voting to finish.",awards:"Wait for the host to clear awards."};
    const hint=game.pause ? paused[game.pause] : game.phase==="won" ? "You earned a team star!" :
      game.phase==="hit" ? "Ready for the next clue!" :
      game.kind==="freeze" ? (game.phase==="freeze"?"Freeze! Hold your pose.":"Dance along until the leader calls Freeze!") :
      game.kind==="mystery" ? "Act out the prompt together." :
      "Call out a number or tap the matching picture."+(game.kind==="bingo"?" Get three in a row!":"");
    item("game-controller",title,hint+(party.remote?"":" The host leads the rounds."),"game-night",labels("#game-night [data-move]"));
  }

  function remote(party,song){
    if(!party.remote){
      item("lock","Remote locked","The host controls the TV. You can still manage your own turn.");
      return;
    }
    const grid="#tv-remote [data-command]";
    const all=Array.from(document.querySelectorAll(grid)).filter(b=>!b.closest("[hidden]"));
    const audio=["play","restart","skip","quieter","louder","lower","higher","music","jazz","bossa","rotate_music"];
    const options=classify=>all.filter(b=>classify(b.dataset.command)).map(b=>b.textContent.trim());
    item("television","TV remote","Use the buttons on Home or tap Remote beside Selected singer on any page. All controls opens the full remote. "+(song?"Check with the singer before changing playback.":np?.party_break?"The queue is held until the host resumes.":"Start plays a waiting song. Key and restart need a song playing."),
      "tv-remote",options(id=>audio.includes(id)));
    if(party.graphics) item("planet","TV graphics · Club Orbit and more","Preview all eight worlds, Club Orbit or a silent Lucky Points sample. Try cherry3d GL, cherry3d GPU or Three.js GL. Orbit also offers ThreeBlood and Three.js GPU. GL uses WebGL2 and GPU uses WebGPU."+
      (party.host?" Run a single TV benchmark or tap Benchmark all scenes on an idle TV. Auto remembers the best renderer for each scene after restart. Review Auto picks at 360p, 720p or 1080p.":" The host can run a benchmark."),
      "graphics-panel",[...(window.clubSceneNames||[]),"Renderer","Preview",...(party.host?["Run on TV","Benchmark all scenes","Auto picks","Stop","FPS","Frame time","Startup"]:[])]);
    item("shooting-star","Star transitions","Choose a speed for songs, games, awards and videos."+
      (party.wipe_ms===0?" Select a speed to enable the preview.":" Preview on an idle TV."),
      "wipe-picker",labels("#tv-remote [data-wipe]").concat(options(id=>id==="wipe_preview")));
    item("confetti","Scenes, photos & Lucky Points","Switch seasonal decorations or try an effect between songs. Points are random.",
      "season-picker",Object.values(party.seasons || {}).concat(options(id=>!audio.includes(id) && !id.startsWith("reel_") && id!=="wipe_preview")));
    if(party.videos) item("film-strip","Video controls","Change the current intermission without losing your place.",
      "remote-video",options(id=>id.startsWith("reel_")));
  }

  function backstage(party,name,draft){
    if(party.active){
      const join=labels('[data-part="join"] button');
      if(!party.joined) item("users","Join the party",name?"Share your stage name to vote or receive invitations. Keep Home open.":"Choose a singer name first, then join Backstage.","party-tools",join);
      else {
        if(party.inbox?.length) item("envelope","You have an invitation","Accept & queue adds the song. Pass declines privately.","party-tools");
        item("users","Invite a singer",Object.keys(party.others).length?"Find a song and tap Nominate or Ask for duet. The recipient decides.":"Waiting for another guest to join Backstage.","party-tools",join);
        if(party.voting) item("guitar","Air guitar live",party.voted?"Your vote is in!":"Volunteer for a solo or vote for another performer.","party-tools",
          labels('[data-part="contest"] button'));
      }
      if(Object.keys(party.family_inbox || {}).some(n=>n!==name))
        item("envelope","Family invitations","Tap a singer with an envelope to answer for them.","family-strip");
    }
    if(!party.host) return;
    if(party.ready) {
      item("list-checks","Party readiness","Check TV, Wi-Fi, singers, sound, library search engine, active phone uploads, QR code, queue, Lucky Points and sleep settings.",
        "party-ready",labels("#party-ready .ready-actions > :not([data-go=aux-check])"));
      item("coffee","Party Break","Finish this song, hold the queue for games and resume with the same Autoplay setting.",
        "hold-next-song",labels("#party-ready [data-break]"));
      if(party.active) item("hands-clapping","Audience reaction controls","Allow or pause cheers for all phones, even with the remote locked.",
        "cheer-switch",labels("#party-ready [data-reaction-switch]"));
    }
    const aux=document.querySelector("#aux-check button");
    if(aux) item("speaker-high","AUX sound check","External karaoke machine and microphones · Check the computer’s audio output before singing."+
      (aux.disabled?" Wait for a break.":" The test uses no microphone."),"aux-check",aux.disabled?[]:labels("#aux-check button"));
    item("trophy","Host desk",party.active?"Share or lock the remote, run air guitar voting and review jokes and nightly awards before airing."+
      (party.chatgpt || party.ai ? " AI drafts use the selected account." : " For optional AI drafts, use Connect ChatGPT on Mac or Linux, or set an API key on the server."):
      "Open Backstage for audience reactions, invitations, voting, emcee and awards. Open locked to keep control of the TV.",
      "host-desk",labels("#host-desk button, #host-desk a"));
    if(party.active) {
      item("megaphone","Talking emcee · "+(party.voice?.enabled?"On":"Off"),
        "Choose a local TV voice style, language, volume and whether to read stage names. Turn off Autoplay for singer introductions.",
        "emcee-booth",labels("#emcee-booth option, #emcee-booth button"));
      if(draft) item("sparkle","Review your script","Edit lobby jokes and song suggestions. After a performance or vote, add approved selfies, prize lines and an optional recap.",
        "emcee-draft",labels("#emcee-draft button"));
    }
    item("film-strip","Intermission videos","Add videos or paste a Drive link. Each phone sends one video at a time, up to 2 GiB each. Tap the upload bar to check progress, cancel or retry while browsing. Preview privately, approve or set aside, then save the rotation. Refresh for other phones’ uploads. Try the included Club Orbit scene.",
      "reel-editor",["Preview","Approve","Set aside","Restore","Start and stop","Time per turn","Scene gaps","Sky theater","Full screen","Play videos between songs","Save rotation"]);
  }

  let np, party, gallery, videos, signature, geek, watch=false, draft=false, offline=false;
  panel.update = data => {
    if (data.np) np=data.np;
    if ("geek" in data) geek=data.geek;
    if ("watch" in data) watch=data.watch;
    if ("offline" in data) offline=data.offline;
    if ("draft" in data) draft=data.draft;
    if ("party" in data) party=data.party;
    if ("videos" in data) videos=data.videos;
    if ("gallery" in data) gallery=data.gallery;
    const name=getUserCookie();
    const song=np?.now_playing, next=np?.next_user;
    const transfers=document.getElementById("transfer-progress")?.hidden===false;
    const state=JSON.stringify([transfers,geek,name,song,np?.playback_id,np?.now_playing_user,np?.up_next,next,
      np?.now_loading,np?.is_paused,np?.autoplay,np?.party_break,np?.next_after,np?.next_after_user,party,gallery,videos,watch,draft,offline,
      draft && labels("#emcee-draft button")]);
    if (signature===state) return;
    signature=state;
    body.replaceChildren();
    if(transfers) item("cloud-arrow-up","Your uploads","Check progress, receipts and retries. Keep this tab open and your phone awake while browsing or using Remote.","transfer-progress");
    if(offline) {
      panel.querySelector("small").textContent="Reconnecting…";
      item("wifi-high","Waiting for the club","Controls will return when the phone reconnects. Check the queue before repeating an action.");
      filter();
      return;
    }
    let label="Choose a song";
    const audio=document.querySelector("#transpose")?" Use Audio settings to change key.":"";
    const mic=(song && isAdmin?" Fine volume is under Audio settings.":"")+
      (document.querySelector("#focus-playing .mic-live-panel")?" Adjust microphone levels under Audio settings.":"");
    if (!np) label="Connecting…";
    else if(np.party_break && !np.now_loading && !song) {
      label="Party Break · Queue held";
      item("coffee","Queue on hold","Keep adding songs. The host resumes the queue from Party readiness.");
    }
    else if(np.now_loading) label="Song loading";
    else if(song) {
      label="On stage · "+(np.now_playing_user || "Karaoke");
      if (ownsFocusSong(np.now_playing_user))
        item("microphone-stage","Your playback controls","Pause, resume or restart."+(isAdmin?" You can also skip or adjust volume.":"")+audio+mic,party?.remote?"home-remote":"focus-playing");
      if(watch) item("monitor-play","Watch along","Follow the muted video here, go full screen or hide it.","watch-along");
    } else if (np.up_next) {
      label="Up next · "+(next||np.up_next);
      if(np.autoplay) item("play","Starting automatically",np.up_next+" will start after the host’s delay.");
      else if(ownsFocusSong(next)) item("play","Ready to sing?","Tap Start when you have the mic."+(isAdmin?" Skip drops this turn.":"")+audio+mic,party?.remote?"home-remote":"focus-pending");
      else {
        const button=document.getElementById("switch-for-turn");
        if(button && !button.hidden) item("users-three","Waiting for the singer",button.textContent.trim()+
          " on this phone, then tap Start when they have the mic.","switch-for-turn");
        else item("hourglass","Waiting for the singer","Let the singer or host start the song when ready.");
      }
    }
    const playing=song || np?.now_loading;
    const following=playing?np.up_next:np?.next_after;
    if(following) item("queue","Get ready · "+((playing?next:np.next_after_user)||"Next singer"),following,"next-song");
    panel.querySelector("small").textContent=label;
    if(!name) item("user-circle","Pick your singer name","Add a stage name or choose someone on this phone.","family-strip");
    item("music-notes-plus","Add your song","Open the songbook, star favorites or tap a song to queue it. Check Queue for your turn.","browse");
    item("users-three","Sharing this phone?", "Use Selected singer to add, switch, edit or forget names. Choose Queue for when adding a song. Tap Using phone for a handoff. Votes and controls follow the singer.","family-strip");
    if(geek) item("waveform","Geek Mode · "+name,geek.text+
      " Estimated note range, longest hold and signature note. Lucky Points stay random.","geek-mode",geek.controls);
    else if(party?.geek?.enabled) item("waveform","Geek Mode · optional",
      "Select the solo singer on the phone that queued the song. Open Geek Mode during playback for private mic estimates or show highlights with Lucky Points. No recording.",
      "family-strip");
    else if(party?.geek) item("waveform","Geek Mode · off",
      party.host?"Open Backstage and choose Offer Geek Mode. Each solo singer can opt in during their song.":"Ask the host to offer Geek Mode for optional pitch and note range estimates.",
      party.host?"host-desk":null);
    if(party){
      if(party.active) {
        const available=party.reactions && song && np.playback_id && !np.now_loading;
        item("heart","Audience reactions · Reacciones",!party.reactions?"Cheers are paused by the host." :
          available?"Tap to cheer silently on TV. No name needed. One cheer per second.":
          "Cheer during songs and Lucky Points. No need to join the roster.",
          available?"audience":null,party.reactions?Object.values(window.ClubLive?.icons || {}).map(([,en,es])=>en+" / "+es):[]);
      }
      games(party);
      remote(party,song);
      backstage(party,name,draft);
    } else item("wifi-high","Checking party controls…","Availability updates automatically.");
    if(videos && !isAdmin) {
      if(videos.enabled) item("video-camera","Share a video","Ask everyone in it first. Choose videos and tap Send for review. Browse songs or use Remote while sending. Tap the upload bar for progress, cancel or retry. The host reviews a silent copy before sharing.",
        "guest-videos",["Upload","Cancel upload","Retry","MP4","MOV","M4V","WebM"]);
      else item("lock","Guest video uploads closed","Ask the host to open guest uploads in Intermission videos.");
    }
    if(videos && isAdmin && gallery?.protected) {
      item("users-three","Guest videos · "+videos.waiting+" waiting",
        videos.enabled ? "Guests can send silent copies. Close guest uploads to stop unfinished transfers. Review each video privately." :
          "Open guest uploads for 4 hours. Watch progress here or in Party readiness. Review a silent copy before sharing.",
        "reel-editor",["Preview","Approve","Delete","Save rotation"]);
    }
    if(gallery?.enabled && !gallery.full) item("camera","Share a selfie","Ask everyone in the shot first. Choose a photo, preview it and tap Send for review. Tap the upload bar for details.","selfie-panel");
    if(gallery?.protected) {
      if(!gallery.enabled) item("camera","Open selfie uploads","Allow guest submissions for four hours. Review photos before showing them on TV.","selfie-panel");
      else item("images","Party selfies · "+(gallery.waiting||0)+" waiting","Approve for TV or remove a photo. Close and clear all ends uploads.",
        "selfie-panel",[gallery.watching?"Pause album imports":"Watch synced album"]);
    }
    if(isAdmin) item("gear","Set the pace","Settings → Queue controls Autoplay. Set the delay in Playback and audio, or turn Autoplay off to wait for Start.","settings");
    filter();
  };
  if (window.pageSignal) window.clubUploads?.subscribe(event=>{
    if (event.type==="change") panel.update({});
  },window.pageSignal());
  panel.update({np:typeof lastNp==="undefined"?null:lastNp});
};
