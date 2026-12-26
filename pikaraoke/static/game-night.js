// Both screens use the same clue and numbered positions. Kids can call out a
// number in either language without joining the roster or borrowing a phone.
window.ClubGames = (() => {
  const kinds = {
    quest:["binoculars","Critter Quest","Busca el animal"],
    bingo:["squares-four","Picture Bingo","Bingo de dibujos"],
    freeze:["sneaker-move","Freeze Dance","Estatuas"],
    mystery:["dice-five","Mystery Challenge","Reto sorpresa"],
    wheel:["pinwheel","Wheel of Destiny","Ruleta del destino"]
  };
  // IDs and deck sizes match lib/game_night.py. The short bilingual riddles
  // have one answer among the twelve pictures, even on the larger board.
  const critters = [
    ["cat","Cat","Gato","I purr and chase yarn.","Ronroneo y persigo ovillos."],
    ["dog","Dog","Perro","I fetch and bark.","Traigo la pelota y ladro."],
    ["fish","Fish","Pez","Fins, scales and no feet.","Aletas, escamas y ni un pie."],
    ["butterfly","Butterfly","Mariposa","I used to be a caterpillar.","Antes era una oruga."],
    ["cow","Cow","Vaca","I chew grass and moo.","Como pasto y hago muu."],
    ["bird","Bird","Pájaro","My band wears feathers.","Mi banda lleva plumas."],
    ["rabbit","Rabbit","Conejo","Long ears, little tail, big hops.","Orejas largas, cola corta, grandes saltos."],
    ["horse","Horse","Caballo","I gallop and neigh.","Galopo y relincho."],
    ["shrimp","Shrimp","Camarón","I swim with a curly tail and ten legs.","Nado con la cola curva y diez patas."],
    ["bug-beetle","Beetle","Escarabajo","My wings hide under hard armor.","Mis alas se esconden bajo una armadura."],
    ["alien","Alien","Extraterrestre","I parked my saucer outside.","Dejé mi platillo volador afuera."],
    ["robot","Robot","Robot","I dance until my batteries die.","Bailo hasta que se me agotan las pilas."]
  ];
  const dance = [
    ["robot","Robot arms","Brazos de robot","Move one joint at a time.","Mueve una articulación a la vez."],
    ["guitar","Air guitar","Guitarra imaginaria","Switch hands every four beats.","Cambia de mano cada cuatro tiempos."],
    ["moon-stars","Moon walk","Paseo lunar","Float in slow motion.","Flota en cámara lenta."],
    ["bird","Flap your wings","Bate las alas","Mirror a partner.","Imita a alguien como en un espejo."],
    ["piano-keys","Invisible piano","Piano invisible","Play two tunes at once.","Toca dos melodías a la vez."],
    ["hand-waving","Wave to your fans","Saluda a tus fans","Make a wave around the room.","Hagan una ola por toda la sala."],
    ["sunglasses","Disco pose","Pose de discoteca","Change poses on every beat.","Cambia de pose en cada tiempo."],
    ["fish","Swim to the beat","Nada al ritmo","Alternate fast and slow.","Alterna entre rápido y lento."]
  ];
  const mystery = [
    ["microphone-stage","Announce a concert on Mars.","Anuncia un concierto en Marte.","Do it like a sports announcer.","Hazlo como comentarista deportivo."],
    ["cat","Make up a cat chorus.","Inventa un coro de gatos.","Add a second harmony.","Añade una segunda voz."],
    ["hand-waving","Clap a beat for us to copy.","Da palmadas para que te imitemos.","Now echo it backwards.","Ahora repítanlo al revés."],
    ["mask-happy","Mime a mystery instrument.","Imita un instrumento sin hablar.","Switch instruments halfway.","Cambia de instrumento a la mitad."],
    ["robot","Give a robot a stage name.","Ponle un nombre artístico a un robot.","Invent its signature dance.","Inventa su baile más famoso."],
    ["guitar","Play a tiny air guitar.","Toca una miniguitarra imaginaria.","Grow it to the size of a bus.","Hazla crecer hasta el tamaño de un autobús."],
    ["crown","Take a royal bow.","Haz una reverencia real.","Stay in character for the applause.","Sigue en personaje durante los aplausos."],
    ["alien","Teach us an alien greeting.","Enséñanos un saludo extraterrestre.","Make it a call and response.","Convierte el saludo en un diálogo."]
  ];
  // Both halves are always printed. Nobody needs to be the translator.
  const bilingualMystery=mystery.slice();
  bilingualMystery[0]=["microphone-stage","Call “Ready?” Echo “¡Listos!”","Di “Ready?” Respondan “¡Listos!”","Trade roles in robot voices.","Cambien de papel con voces de robot."];
  bilingualMystery[2]=["hand-waving","Clap “one, two.” Echo “uno, dos.”","Aplaudan “one, two”. Repitan “uno, dos”.","Add a third beat and switch languages.","Añadan un tercer tiempo y cambien de idioma."];
  bilingualMystery[4]=["robot","Say “Dance!” Move. Say “¡Alto!” Freeze.","Di “Dance!” y bailen. Di “¡Alto!” y paren.","Take turns leading the band.","Túrnense para dirigir la banda."];
  bilingualMystery[6]=["crown","Call “Encore!” Echo “¡Otra!”","Di “Encore!” Respondan “¡Otra!”","Whisper first, then cheer.","Primero susurren, luego animen."];
  const el = (tag,cls,text="")=>{
    const n=document.createElement(tag);
    n.className=cls;
    n.textContent=text;
    return n;
  };
  function icon(name) {
    const i=el("i","ph ph-"+name);
    i.setAttribute("aria-hidden","true");
    return i;
  }
  function btn(label,click) {
    const b=el("button","gn-button",label);
    b.type="button";
    b.onclick=click;
    return b;
  }
  function pair(en,es,cls,bilingual){
    const block=el("div",cls);
    const line=el("div","",en);
    line.lang="en";
    block.append(line);
    if(bilingual) {
      const spanish=el("div","gn-es",es);
      spanish.lang="es";
      block.append(spanish);
    }
    return block;
  }
  function meter(stars) {
    const box=el("div","gn-meter");
    const lit=stars && stars%5===0 ? 5 : stars%5;
    box.append(el("span","gn-lit","★".repeat(lit)),el("span","","☆".repeat(5-lit)),el("b","",String(stars)));
    box.setAttribute("aria-label","Team stars / Estrellas del equipo · "+stars);
    return box;
  }
  function board(g,pick) {
    const grid=el("div","gn-board");
    grid.style.setProperty("--cols",g.kind==="bingo"?3:g.challenge?5:4);
    g.board.forEach((code,i)=>{
      const [glyph,en,es]=critters[code];
      const marked=g.marks.includes(code) || (g.phase==="won" && g.target===code);
      const tile=pick ? btn("",()=>pick(i)) : el("div","");
      tile.className="gn-tile"+(marked?" marked":"");
      tile.style.setProperty("--hue",String((code*137+148)%360));
      tile.append(el("span","gn-num",String(i+1)),icon(glyph));
      tile.setAttribute("aria-label",(i+1)+" · "+en+(g.bilingual?" / "+es:"")+(marked?" ✓":""));
      if (marked) tile.append(el("span","gn-tick","✓"));
      if (pick) tile.disabled=marked || g.phase!=="play";
      grid.append(tile);
    });
    return grid;
  }
  // Wedge zero is centred under the top pointer. Only the server chooses
  // winners. A late phone joins the existing turn, never spins its own draw.
  function wheel(g) {
    const frame = el("div","gn-card destiny");
    const puzzle = g.mode==="challenge" || !g.names.length;
    const deck = g.bilingual ? bilingualMystery : mystery;
    const entries = puzzle ? deck.map(row=>row[0]) : g.names;
    const repeats = Math.ceil(6 / entries.length);
    const labels = Array.from({length: repeats}, () => entries).flat();
    const spinning = g.remaining > 0;
    const winner = g.winners[0] ?? 0;
    const step = 360 / labels.length;
    const rim = el("div","wheel-rim"), disc = el("div","wheel-disc");
    rim.setAttribute("aria-hidden","true");
    const palette = ["#b72f62","#106e84","#5e3dac","#ac4b1f","#14715c","#2e55a1"];
    const wedges = [];
    labels.forEach((label,i)=>{
      const col = i===labels.length-1 && i%6===0 ? "#306baa" : palette[i%6];
      wedges.push(col+" "+(i*step)+"deg "+((i+1)*step-.6)+"deg","#ffeca1 0 "+((i+1)*step)+"deg");
      const name = el("span","wheel-label");
      name.style.transform="rotate("+i*step+"deg)";
      if (puzzle) name.append(icon(label));
      else name.append(el("b","",label));
      disc.append(name);
    });
    disc.style.background = "conic-gradient(from "+(-step/2)+"deg,"+wedges.join(",")+")";
    disc.style.setProperty("--landing",(1800-winner*step)+"deg");
    frame.style.setProperty("--start",(g.remaining-3200)+"ms");
    disc.classList.toggle("crowded",labels.length>12);
    rim.append(disc, el("div","wheel-hub","★"),el("div","wheel-pin"));
    const copy = el("div","wheel-copy");
    const text=(en,es,cls)=>pair(en,es,cls,g.bilingual);
    copy.append(text("Wheel of Destiny","Ruleta del destino","wheel-title"));
    const result=el("div","wheel-result");
    if (!g.mode) {
      result.append(text(g.names.length+" volunteers",g.names.length+" en la ruleta","wheel-winner"),
        text("Join on Home or try a team challenge.","Únete en Home o prueba un reto en equipo.","gn-hint"));
    } else if (puzzle) {
      const [,en,es]=deck[winner];
      result.append(text(en,es,"wheel-winner"));
    } else {
      const names=g.winners.map(i=>g.names[i]);
      result.append(text(names.length>1 ? "Duet!" : "Solo!",names.length>1 ? "¡Dúo!" : "¡Solista!","gn-hint"));
      const title=el("div","wheel-winner",names.join(" + "));
      if(title.textContent.length>22) title.classList.add("long-names");
      result.append(title);
    }
    if (spinning) {
      frame.classList.add("spinning");
      copy.append(text("Spinning…","Girando…","wheel-spinning"));
    }
    result.setAttribute("role","status");
    copy.append(result,text("Play or pass. Your queue stays put.","Juega o pasa. La cola no cambia.","wheel-note"));
    frame.append(rim,copy);
    return frame;
  }

  function wheelControls(panel,g,s,move,tr) {
    const name=getUserCookie();
    const delayed=[];
    function action(label,command,fields={},disabled=false) {
      const b=btn(label,()=>move(command,fields));
      b.dataset.move=command;
      if (fields.mode) b.dataset.spin=fields.mode;
      b.disabled=disabled;
      if(!disabled && g.remaining>0 && command!=="withdraw") {
        b.disabled=true;
        delayed.push(b);
      }
      panel.append(b);
      return b;
    }
    if (g.names.length) panel.append(el("div","gn-note",g.names.join("  ·  ")));
    if(name) {
      const label=g.joined ? tr("Withdraw","Salir") : tr("Volunteer","Participar");
      action(label+" · "+name,g.joined?"withdraw":"volunteer",{wheel:g.wheel});
    } else panel.append(el("div","gn-note",tr("Choose a singer to volunteer.","Elige un nombre para participar.")));
    panel.append(el("div","gn-note",tr("Your name goes on TV. Ask before adding someone on a shared phone.",
      "Tu nombre saldrá en la tele. Pide permiso si compartes el teléfono.")));
    if (s.remote && !g.pause) {
      action(tr("Spin for solo","Girar para solista"),"spin",{mode:"solo"},g.names.length<1);
      action(tr("Spin for duet","Girar para dúo"),"spin",{mode:"duet"},g.names.length<2);
      action(tr("Team challenge","Reto en equipo"),"spin",{mode:"challenge"});
    }
    if(delayed.length) setTimeout(()=>delayed.forEach(b=>{b.disabled=false;}),g.remaining);
  }

  function card(g,pick) {
    if(g.kind==="wheel") return wheel(g);
    const duo=g.bilingual;
    const copy=(en,es,cls="gn-clue")=>pair(en,es,cls,duo);
    const [symbol,title,titulo]=kinds[g.kind];
    const frame=el("div","gn-card");
    const head=el("div","gn-head");
    head.append(icon(symbol),copy(title,titulo,"gn-title"),meter(g.stars));
    frame.append(head);
    const body=el("div","gn-body");
    const prompt=el("div","gn-prompt");
    frame.append(body);
    body.append(prompt);
    const won=g.phase==="won", jackpot=won && g.stars%5===0;
    const draw=g.board.length>0;
    const deck=draw ? critters : g.kind==="freeze" ? dance : duo ? bilingualMystery : mystery;
    const [glyph,en,es,hard,dificil]=deck[g.target];
    if(won || g.phase==="hit") {
      const msg=jackpot?["Star party!","¡Fiesta de estrellas!"]:g.kind==="bingo" && won?
        ["Bingo!","¡Bingo!"]:won?["Team star!","¡Estrella en equipo!"]:["Got it!","¡Acertaron!"];
      prompt.append(icon(won?"confetti":"seal-check"),copy(...msg));
      if (draw) prompt.append(copy(en,es,"gn-hint"));
      frame.classList.add("gn-success");
    } else if (g.phase==="freeze") {
      prompt.append(icon("pause-circle"),copy("Freeze!","¡Estatuas!"));
      frame.classList.add("gn-frozen");
    } else if(draw) {
      if(!g.challenge) prompt.append(icon(glyph));
      prompt.append(copy(...(g.challenge?[hard,dificil]:[en,es])));
      const hint=g.kind==="bingo" ? ["Find it. Three in a row wins!","Encuéntralo. ¡Tres en línea para ganar!"] :
        ["Call out the number!","¡Di el número en voz alta!"];
      prompt.append(copy(...hint,"gn-hint"));
    } else {
      prompt.append(icon(glyph),copy(en,es));
      if(g.challenge) prompt.append(copy(hard,dificil,"gn-hint"));
    }
    if(draw) body.append(board(g,pick));
    return frame;
  }

  function phone(root,send) {
    const panel=root.querySelector(".gn-panel"), report=root.querySelector("[role=status]");
    const summary=root.querySelector("summary");
    let previous, duo=false, challenge=false;
    function render(s) {
      const g=s.game;
      root.hidden=!g && !s.remote;
      const key=JSON.stringify([s.remote,g?.kind==="wheel"?{...g,remaining:0}:g,s.stars]);
      if(key===previous) return;
      previous=key;
      if(g) {duo=g.bilingual;challenge=g.challenge;}
      summary.textContent=g ? "Family Game Night · "+kinds[g.kind][1] : "Family Game Night";
      summary.prepend(icon("game-controller"));
      panel.replaceChildren();
      report.textContent="";
      if(root.hidden) return;
      const tr=(en,es)=>duo ? en+" / "+es : en;
      let busy=false;
      async function move(action,fields={}) {
        if (busy) return;
        busy=true;
        try {
          const result=await send({id:g?.id,move:action,...fields});
          if(result.retry) report.textContent=tr("Try another picture!","¡Prueba otro dibujo!");
        } catch(e) {report.textContent=e.message;}
        finally {busy=false;}
      }
      if (!g) {
        const options=el("div","gn-options");
        function option(label,checked,update) {
          const line=el("label","");
          const box=el("input","");
          box.type="checkbox";box.checked=checked;
          box.onchange=()=>update(box.checked);
          line.append(box,document.createTextNode(" "+label));options.append(line);
        }
        option("English + Español",duo,value=>duo=value);
        option("Challenge · Nivel difícil",challenge,value=>challenge=value);
        panel.append(meter(s.stars||0),options,pair("One team. Five stars for fireworks! Play with an empty queue or during Party Break.",
          "¡Cinco estrellas para los fuegos artificiales! Jueguen con la cola vacía o durante la pausa.","gn-note",true));
        const menu=el("div","gn-menu");
        for(const [kind,[glyph,en,es]] of Object.entries(kinds)){
          const b=btn("",()=>move("start",{kind,bilingual:duo,challenge}));
          b.dataset.kind=kind;
          b.append(icon(glyph),pair(en,es,"",true));
          menu.append(b);
        }
        panel.append(menu);
        return;
      }
      if(g.pause) {
        const paused={
          song:["Waiting for an empty queue or Party Break.","Esperando una pausa o que se vacíe la cola."],
          awards:["Clear awards to play.","Cierra los premios para jugar."],
          vote:["Waiting for voting to end.","Esperando a que termine la votación."]
        };
        panel.append(meter(g.stars),pair(...paused[g.pause],"gn-note",duo));
      } else {
        panel.append(card(g,i=>move("pick",{tile:i})));
        if(g.kind==="freeze" && g.phase==="play")
          panel.append(el("div","gn-note",tr("Follow the move. The leader taps Freeze now to mute the lobby music.","Sigan el paso. Quien dirige toca ¡Estatuas! para silenciar la música.")));
        if(g.phase==="play" && g.board.length)
          panel.append(el("div","gn-note",tr("Tap the picture your team spots.","Toca el dibujo que encuentre tu equipo.")));
      }
      function control(action,en,es,main=false) {
        const b=btn(tr(en,es),()=>move(action));
        b.dataset.move=action;
        if(main) b.classList.add("gn-main");
        panel.append(b);
      }
      if(g.kind==="wheel") wheelControls(panel,g,s,move,tr);
      if(!s.remote) {
        panel.append(el("div","gn-note",tr("The host leads the rounds.","El anfitrión dirige las rondas.")));
        return;
      }
      if(!g.pause && g.kind!=="wheel") {
        if(g.phase==="hit") control("next","Next clue","Otra pista",true);
        else if(g.phase==="won") control("next","Play again","Otra ronda",true);
        else {
          if(g.kind==="freeze" && g.phase==="play") control("freeze","Freeze now!","¡Estatuas!",true);
          else if(!g.board.length) control("done","We did it!","¡Lo logramos!",true);
          control("skip","Pass","Pasar");
        }
      }
      control("end","End game","Terminar juego");
    }
    return render;
  }
  return {card,phone,kinds};
})();
