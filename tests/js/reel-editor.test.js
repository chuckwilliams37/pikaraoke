import { it, expect, vi, afterEach } from "vitest";
import "../../pikaraoke/static/reel-editor.js";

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
    ["status","access","folder","controls","transfer","progress","cancel","import","add","enabled","gap","list","save","upload"]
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
  expect(get("list").querySelector("select").value).toBe("movie");
  expect(get("list").children).toHaveLength(1);
  expect(fetch).toHaveBeenCalledTimes(1);
});
