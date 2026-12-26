// Singers, the remote and the host have different permissions. Use the same
// live payloads as the controls instead of keeping a second polling loop.
window.initPartyGuide = () => {
  const panel=document.getElementById("phone-guide");
  const body=panel.querySelector("section");
  let np, party, gallery, signature;
  panel.update = data => {
    if (data.np) np=data.np;
    if ("party" in data) party=data.party;
    if ("gallery" in data) gallery=data.gallery;
    const name=getUserCookie();
    const song=np?.now_playing, next=np?.next_user;
    const state=JSON.stringify([name,song,np?.now_playing_user,np?.up_next,next,
      np?.now_loading,np?.autoplay,party,gallery]);
    if (signature===state) return;
    signature=state;
    body.replaceChildren();
    function item(icon,title,text,target) {
      const row=document.createElement(target?"button":"div");
      if(target) {
        row.type="button";
        row.onclick=()=>{
          const dest=document.getElementById(target);
          if (!dest || dest.hidden) return;
          if (target==="family-strip") {dest.querySelector("#family-select").click();return;}
          if (dest.tagName==="DETAILS") dest.open=true;
          dest.scrollIntoView({block:"center"});
          dest.querySelector("summary")?.focus({preventScroll:true});
        };
      }
      const mark=document.createElement("i"), copy=document.createElement("span");
      mark.className="ph ph-"+icon;
      const heading=document.createElement("b");
      heading.textContent=title;
      copy.append(heading,document.createTextNode(text));
      row.append(mark,copy);
      if(target) row.append(document.createTextNode("›"));
      body.append(row);
    }
    const status=panel.querySelector("small");
    let label="Choose a song";
    if (!np) label="Connecting…";
    else if(np.now_loading) label="Song loading";
    else if(song) {
      label="On stage · "+(np.now_playing_user || "Karaoke");
      if (ownsFocusSong(np.now_playing_user))
        item("microphone-stage","Your playback controls","Use pause, restart or the sliders above to adjust the key. Restart returns to Start when Autoplay is off.","focus-playing");
      if (next) item("queue","Get ready · "+next,np.up_next);
    } else if (np.up_next) {
      label="Up next · "+(next||np.up_next);
      if(np.autoplay) item("play","Starting automatically",np.up_next+" will start after the host’s delay.");
      else if(ownsFocusSong(next)) item("play","Ready to sing?","Tap Start above when you have the mic. There's no countdown.","focus-pending");
      else item("hourglass","Waiting for the singer","Let the singer or host start the song when ready.");
    }
    status.textContent=label;
    item("music-notes-plus",name?"Add your song":"Pick your singer name", (name?"":"Tap Join in to sing. ")+"Browse the songbook or search, add a song, then check Queue for your turn.");
    item("users-three","Sharing this phone?", "Tap Selected singer to add family names. Choose who sings each song. Tap Using phone to hand it over. Stars, votes and controls follow the selected singer.","family-strip");
    if(party?.remote || party?.game) item("game-controller","Family Game Night",
      party.game ? "Call out a number or tap a tile. Songs take priority." :
        "Try picture games, dance or team challenges. Choose English + Español for both languages.","game-night");
    if(party?.remote) {
      const hint=party.videos ? " Video buttons control intermissions." : "";
      item("television","TV remote", (song?"Pause, volume and key affect everyone. Check with the singer first.":"Switch scenes, choose seasonal decorations or launch fireworks between songs.")+hint,"tv-remote");
    } else if (party) item("lock","Remote locked","The host controls the TV. You can still manage your own turn.");
    if(party?.active){
      if(!party.joined) item("users","Join the party","Join Backstage to vote, invite a duet partner or receive nominations. Keep Home open.","party-tools");
      else {
        if(party.inbox?.length) item("envelope","You have an invitation","Accept & queue adds the song. Pass declines privately.","party-tools");
        item("users","Invite a singer",Object.keys(party.others).length?"Choose a guest and song. They decide whether to accept your duet or nomination.":"Waiting for another guest to join Backstage.","party-tools");
        if(party.voting) item("guitar","Air guitar live",party.voted?"Your vote is in!":"Volunteer for a solo or vote for another performer.","party-tools");
      }
    }
    if (gallery?.enabled) item("camera","Share a selfie","Ask everyone in the shot first. Preview your photo and send it for host approval.","selfie-panel");
    else if (gallery?.protected) item("camera","Open selfie uploads","Review photos before showing them on TV.","selfie-panel");
    if(party?.host) {
      item("trophy","Host desk",party.active?"Manage voting, the remote, emcee and awards.":"Open Backstage to enable games and invitations and share the TV remote.","party-tools");
      item("film-strip","Intermission videos","Upload a clip or paste a Drive link. Choose the scene and time per turn.","reel-editor");
    }
    if(isAdmin) item("gear","Set the pace","Settings → Queue controls Autoplay. Set the delay in Playback and audio, or turn Autoplay off to wait for Start.");
    if(!party) item("wifi-high","Checking party controls…","Availability updates automatically.");
  };
  panel.update({np:typeof lastNp==="undefined"?null:lastNp});
};
