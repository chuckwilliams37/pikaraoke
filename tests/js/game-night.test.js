import {afterEach,it,expect,vi} from "vitest";
import "../../pikaraoke/static/game-night.js";

const g={board:Array.from({length:12},(_,i)=>i),kind:"quest",marks:[],stars:0,
  phase:"play",bilingual:true,challenge:false,target:3,id:"one"};

afterEach(()=>document.body.replaceChildren());
it("uses the same bilingual clue, numbers and answer on the phone and TV",()=>{
  const choose=vi.fn();
  const tv=ClubGames.card(g),phone=ClubGames.card(g,choose);
  expect(phone.textContent).toBe(tv.textContent);
  expect(tv.textContent).toContain("Mariposa");
  expect(tv.querySelector("button")).toBeNull();
  const tile=phone.querySelectorAll(".gn-tile")[3];
  expect(tile.getAttribute("aria-label")).toBe("4 · Butterfly / Mariposa");
  tile.click();
  expect(choose).toHaveBeenCalledWith(3);
  const hard=ClubGames.card({...g,challenge:true});
  expect(hard.textContent).toContain("oruga");
  expect(hard.textContent).not.toContain("Butterfly");
  expect(ClubGames.card({...g,bilingual:false}).querySelector("[lang=es]")).toBeNull();
});

it("offers call and response and extra steps without requiring translation",()=>{
  for(const kind of ["freeze","mystery"]) for(let i=0;i<8;i++){
    const card=ClubGames.card({...g,board:[],kind,challenge:true,target:i});
    expect(card.querySelector(".gn-hint [lang=es]").textContent.length).toBeGreaterThan(0);
    if (kind==="mystery" && i===6) expect(card.textContent).toContain("¡Otra!");
  }
});

it("keeps non-leaders on tile duty and preserves the game while a singer is ready",()=>{
  document.body.innerHTML='<details><summary></summary><div class="gn-panel"></div><div role="status"></div></details>';
  const root=document.querySelector("details");
  const draw=ClubGames.phone(root,vi.fn());
  draw({game:g,remote:false});
  expect(root.querySelectorAll(".gn-tile")).toHaveLength(12);
  expect(root.querySelector("[data-move]")).toBeNull();
  draw({game:{...g,pause:"song"},remote:false});
  expect(root.querySelector(".gn-tile")).toBeNull();
  expect(root.textContent).toContain("Esperando");
  draw({game:{...g,phase:"won",stars:5},remote:true});
  expect(root.textContent).toContain("¡Fiesta de estrellas!");
  expect(root.querySelector("[data-move=next]")).not.toBeNull();
});
