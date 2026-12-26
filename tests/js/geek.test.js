import {it,expect} from "vitest";
import "../../pikaraoke/static/geek.js";

const {meter,detector,card,name}=window.ClubGeek;

it("reads known test tones across common Mac input rates and wipes scratch audio",()=>{
  for(const rate of [32000,44100,48000,96000]){
    const pitch=detector(rate);
    for(const freq of [83,110,220,261.63,440,659.25,880,987.77]){
      const samples=Float32Array.from({length:Math.ceil(.05*rate)},(_,i)=>{
        const a=i*2*Math.PI*freq/rate;
        return .25*Math.sin(a)+.12*Math.sin(2*a)+.02;
      });
      expect(Math.abs(pitch(samples)-(69+12*Math.log2(freq/440)))).toBeLessThan(.18);
      expect(samples.every(v=>v===0)).toBe(true);
    }
  }
  expect(name(69)).toBe("A4");
});

it("rejects silence, low levels, clipping and aperiodic input",()=>{
  const pitch=detector(48000);
  let seed=57;
  const noise=()=>((seed=(seed*16807)%2147483647)/2147483647-.5)*.3;
  for(const fn of [()=>0,()=>.025,()=>1,i=>.001*Math.sin(i/15),noise]){
    expect(pitch(Float32Array.from({length:2048},(_,i)=>fn(i)))).toBeNull();
  }
});

it("counts stable tones, ignores blips and never bridges a gap or a pause",()=>{
  const m=meter();
  let time=0;
  function hold(note,count) {
    for(let i=0;i<count;i++) m.add(note+.3*Math.sin(i),time+=.05);
  }
  hold(57,21);
  expect(m.summary()).toBeNull();
  time+=2;
  hold(57,41);
  m.cut();
  hold(57,21);
  hold(80,3);
  hold(69,31);
  m.add(null,time);
  hold(69,11);
  const stats=m.summary();
  expect(stats).toEqual({low:57,high:69,favorite:57,count:2,hold:20,total:60});
  expect(card(stats,"en").textContent).toContain("Octave explorer");
  expect(card(stats,"es",true).textContent).toContain("2,0 s");
  expect(card(stats,"en",true).querySelectorAll("small")).toHaveLength(3);
});
