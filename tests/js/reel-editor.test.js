import { it, expect, vi, afterEach, beforeEach } from "vitest";
import "../../pikaraoke/static/uploads.js";
import "../../pikaraoke/static/reel-editor.js";

beforeEach(()=>vi.stubGlobal("clubUploads",window.createClubUploads("/club")));

afterEach(()=>{
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("rejects oversized videos locally and releases the same file for retry after a lost connection", async()=>{
  vi.stubGlobal("pikaraokeConfig",{basePath:""});
  vi.stubGlobal("fetch",vi.fn(async()=>({ok:true,json:async()=>({
    enabled:false,version:"first",gap:20,files:{},clips:[],folder:"Movies"
  })})));
  const responses=[];
  vi.stubGlobal("XMLHttpRequest",class {
    upload={};
    open(){}
    setRequestHeader(){}
    send(){responses.push(this);}
    abort(){this.onabort();this.onloadend();}
  });
  document.body.innerHTML='<details id="reel-editor">'+
    ["status","access","folder","controls","transfer","progress","cancel","import","add","enabled","gap","list","save","upload","batch","review","count","aside","aside-count","shelved","refresh","drive","drive-form","saved","draft","jump","rotation"]
      .map(key=>'<div data-reel="'+key+'"></div>').join("")+"</details>";
  const get=name=>document.querySelector('[data-reel="'+name+'"]');
  window.initReelEditor();
  const panel=document.querySelector("#reel-editor");
  panel.open=true;
  panel.ontoggle();
  await vi.waitFor(()=>expect(get("controls").disabled).toBe(false));
  const picker=get("upload");
  const pick=async size=>{
    picker.value="family.mp4";
    picker.files=[{name:picker.value,size}];
    await picker.onchange({target:picker});
  };
  await pick(2**31+1);
  expect(responses).toHaveLength(0);
  expect(get("status").textContent).toContain("2 GiB");
  expect(picker.value).toBe("");
  const first=pick(400);
  responses[0].upload.onprogress({loaded:100});
  expect(get("progress").value).toBe(25);
  responses[0].onerror();
  responses[0].onloadend();
  await first;
  expect(picker.value).toBe("");
  expect(get("controls").disabled).toBe(false);
  const retry=pick(400);
  get("cancel").click();
  await retry;
  expect(get("status").textContent).toContain("canceled");
  expect(get("transfer").hidden).toBe(true);
  const last=pick(400);
  Object.assign(responses[2],{status:200,response:{key:"movie",name:"family.mp4"}});
  responses[2].onload();
  responses[2].onloadend();
  await last;
  expect(get("list").children).toHaveLength(0);
  const approve = [...get("review").querySelectorAll("button")].find(b=>b.textContent==="Approve");
  approve.click();
  expect(get("list").querySelector("select").value).toBe("movie");
  expect(get("list").children).toHaveLength(1);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("keeps the next file moving and retries just the failure without publishing",async()=>{
  vi.stubGlobal("pikaraokeConfig",{basePath:""});
  const fetch = vi.fn(async()=>({ok:true,json:async()=>({
    enabled:true,version:"one",gap:10,files:{},clips:[],folder:"Movies"
  })}));
  vi.stubGlobal("fetch",fetch);
  const files=[];
  vi.stubGlobal("XMLHttpRequest",class {
    upload={};
    open(){}
    setRequestHeader(){}
    send(file) {
      files.push(file.name);
      queueMicrotask(()=>{
        if (files.length===2) this.onerror();
        else {
          this.status=200;
          this.response={key:file.name,name:file.name};
          this.onload();
        }
        this.onloadend();
      });
    }
  });
  document.body.innerHTML='<details id="reel-editor">'+
    ["status","access","folder","controls","transfer","progress","cancel","import","add","enabled","gap","list","save","upload","batch","review","count","aside","aside-count","shelved","refresh","drive","drive-form","saved","draft","jump","rotation"]
      .map(key=>'<div data-reel="'+key+'"></div>').join("")+"</details>";
  const get=name=>document.querySelector('[data-reel="'+name+'"]');
  window.initReelEditor();
  const panel=document.querySelector("#reel-editor");
  panel.open=true;
  panel.ontoggle();
  await vi.waitFor(()=>expect(get("controls").disabled).toBe(false));
  const input=get("upload");
  input.files=["first.mp4","second.mp4","third.mp4"].map(name=>({name,size:1000}));
  await input.onchange({target:input});
  expect(get("count").textContent).toBe("2");
  expect(get("batch").textContent).toContain("second.mp4");
  get("batch").querySelector("button").click();
  await vi.waitFor(()=>expect(get("count").textContent).toBe("3"));
  expect(files).toEqual(["first.mp4","second.mp4","third.mp4","second.mp4"]);
  expect(get("list").children.length).toBe(0);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("stages guest choices, reports real progress and waits for confirmation before showing a receipt",async()=>{
  vi.stubGlobal("pikaraokeConfig",{basePath:"/club"});
  const pages=new AbortController();
  vi.stubGlobal("pageSignal",()=>pages.signal);
  vi.stubGlobal("onPageSocket",vi.fn());
  vi.stubGlobal("fetch",vi.fn(async()=>({ok:true,json:async()=>({enabled:true})})));
  const calls=[];
  vi.stubGlobal("XMLHttpRequest",class {
    upload={};
    open(method,url){this.url=url;}
    setRequestHeader(){}
    send(){calls.push(this);}
    abort(){this.onabort();this.onloadend();}
  });
  document.body.innerHTML='<details id="guest-videos" hidden>'+
    ["status","saved","controls","indicator","transfer","progress","bytes","cancel","upload","batch","send","selection"]
      .map(key=>'<div data-reel="'+key+'"></div>').join("")+"</details>";
  const get=name=>document.querySelector('[data-reel="'+name+'"]');
  window.initReelEditor();
  await vi.waitFor(()=>expect(document.querySelector("#guest-videos").hidden).toBe(false));
  const input=get("upload");
  input.files=["private family name.MOV","two.mp4"].map(name=>({name,size:2**20}));
  input.onchange({target:input});
  expect(calls.length).toBe(0);
  expect(get("selection").textContent).toContain("private family name.MOV");
  const done=get("send").onclick();
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe("/club/api/reels/submit?format=mov");
  calls[0].upload.onprogress({loaded:2**19});
  expect(get("indicator").textContent).toContain("1 of 2 · 50%");
  expect(get("bytes").textContent).toContain("512 KiB of 1.0 MiB");
  calls[0].upload.onprogress({loaded:2**20});
  expect(get("status").textContent).toContain("Making a silent copy");
  expect(get("batch").textContent).not.toContain("In review");
  Object.assign(calls[0],{status:201,response:{submitted:true,receipt:"ab12ef"}});
  calls[0].onload();
  calls[0].onloadend();
  await vi.waitFor(()=>expect(calls).toHaveLength(2));
  expect(get("batch").textContent).toContain("In review · AB12EF");
  expect(get("indicator").textContent).toContain("2 of 2");
  get("cancel").click();
  await done;
  expect(get("transfer").hidden).toBe(true);
  expect(get("batch").textContent).toContain("Retry");
  expect(fetch).toHaveBeenCalledTimes(1);
  pages.abort();
});
