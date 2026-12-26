import * as T from "three";

// Shared optical effects for the observatory, the turntable, the star and the finale.
export function lightshow(scene,stage,palette,arches) {
  const time={value:0}, theme={value:0}, energy={value:0};
  const plane=new T.PlaneGeometry(1,1);
  const background=new T.Mesh(plane,new T.ShaderMaterial({
    uniforms:{time,theme,energy},
    vertexShader:`varying vec2 coord;
    void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    uniform float time,theme,energy; varying vec2 coord;
    float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    float noise(vec2 p){vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    void main(){
      vec2 p=(coord-.5)*vec2(3.65,2.12);p.y-=.22;
      float t=time*.13,r=length(p),a=atan(p.y,p.x);
      float f=noise(p*3.+t)*.52+noise(p*7.-t*.6)*.29+noise(p*17.+t)*.13+noise(p*43.)*.06;
      vec3 tint=vec3(.12,.4,.92),accent=vec3(.82,.09,.62);
      float path=abs(p.y-.34*sin(3.*p.x+t)-f*.7+.27);
      float light=exp(-path*4.)*f;
      if(theme==1.){
        tint=vec3(.95,.16,.37);accent=vec3(.97,.45,.11);
        light=.5*pow(max(0.,cos(30.*r-6.*t+sin(6.*a+t))),7.)+.2;
      } else if(theme==2.||theme<0.){
        tint=vec3(.07,.69,.86);accent=vec3(.7,.13,.92);
        if(energy>.82)accent=vec3(1.,.53,.12);
        light=pow(.5+.5*cos(a*31.+t*2.+f*2.),5.)*.56+.18;
      }
      vec3 color=vec3(.03,.018,.125)+mix(tint,accent,.5+.45*sin(a*2.+t))*
        (light*.73+f*.34)*smoothstep(.1,.74,r);
      gl_FragColor=vec4(color,1.);
    }`
  }));
  background.scale.set(90,53,1);background.position.z=-35;scene.add(background);
  const halo=document.createElement("canvas");
  halo.width=halo.height=128;
  const ctx=halo.getContext("2d"), gradient=ctx.createRadialGradient(64,64,0,64,64,64);
  for (const [s,a] of [[0,1],[.06,.96],[.14,.42],[.38,.11],[1,0]]) gradient.addColorStop(s,"rgba(255,255,255,"+a+")");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const glow=new T.CanvasTexture(halo);
  const bulbs=new T.InstancedMesh(plane,new T.MeshBasicMaterial({map:glow,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending}),6*88);
  bulbs.frustumCulled=false;
  scene.add(bulbs);
  const pose=new T.Object3D(),c=new T.Color();
  const tiles=new T.InstancedMesh(new T.BoxGeometry(.365,.021,.373),new T.MeshBasicMaterial(),42*32);
  stage.add(tiles);
  for(let i=0;i<tiles.count;i++){
    pose.position.set((i%42-20.5)*.405,-2.921,Math.floor(i/42)*.405-7.5);
    pose.updateMatrix();
    tiles.setMatrixAt(i,pose.matrix);
  }
  // Six independent music notes orbit on either side of the words.
  const notes=[];
  for(let i=0;i<6;i++){
    const root=new T.Group();stage.add(root);
    const metal=new T.MeshStandardMaterial({color:palette[i],roughness:.24,metalness:.42,
      emissive:palette[i],emissiveIntensity:.4});
    for(let k=0;k<2;k++){
      const head=new T.Mesh(new T.SphereGeometry(.23,24,16),metal);
      head.position.set(k*.63-.46,k*.15-.45,0);head.scale.set(1,.73,.62);head.rotation.z=.32;
      const stem=new T.Mesh(new T.CylinderGeometry(.048,.048,1.07,14),metal);
      stem.position.set(k*.63-.28,k*.15+.08,0);root.add(head,stem);
    }
    const beam=new T.Mesh(new T.BoxGeometry(.741,.19,.104),metal);
    beam.rotation.z=.234;beam.position.set(.04,.63,0);root.add(beam);
    notes.push(root);
  }
  return (t,mode,power)=>{
    time.value=t;theme.value=mode;energy.value=power;
    for(let j=0;j<arches.length;j++){
      for(let i=0;i<88;i++){
        const a=Math.PI*i/87, r=8+j*.5;
        pose.position.set(Math.cos(a)*r,arches[j].position.y+Math.sin(a)*r,-5.9-j*2);
        const f=.5+.5*Math.cos(t*3.8-i*.31+j*.67);
        pose.scale.setScalar(.65+f*.55+power*.64);pose.updateMatrix();
        bulbs.setMatrixAt(j*88+i,pose.matrix);
        bulbs.setColorAt(j*88+i,c.copy(arches[j].material.color).multiplyScalar(.6+f*2.4+power));
      }
    }
    bulbs.instanceMatrix.needsUpdate=bulbs.instanceColor.needsUpdate=true;
    for(let i=0;i<tiles.count;i++){
      const x=i%42-20.5,y=Math.floor(i/42)-16;
      const pulse=.5+.5*Math.sin(Math.hypot(x,y)*.66-t*3.8);
      c.setHSL((.53+mode*.11+x*.014+t*.04)%1,.94,.52);
      tiles.setColorAt(i,c.multiplyScalar(.015+(.22+power*.43)*pulse**4));
    }
    tiles.instanceColor.needsUpdate=true;
    notes.forEach((m,i)=>{
      const a=t*.57+i*2.53;
      m.position.set((i%2?1:-1)*(6.3+2.44*Math.cos(a)),3.42+1.77*Math.sin(a),-4-2.4*Math.cos(a));
      m.rotation.set(.25*Math.sin(a),.58*Math.sin(2*a),.43*Math.cos(a));
      m.scale.setScalar(.57+.12*Math.cos(a)+power*.32);
    });
  };
}

export function planet() {
  const globe=new T.SphereGeometry(1.04,96,64);
  const mat=new T.ShaderMaterial({
    vertexShader:`varying vec3 n; varying vec2 st;
      void main(){st=uv;n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 n;varying vec2 st;
      void main(){
        float bands=st.y+.013*sin(st.x*31.416+sin(st.y*45.))+.005*cos(st.x*69.115);
        float w=sin(48.*bands)+.42*sin(119.*bands)+.2*sin(238.*bands);
        vec3 c=mix(vec3(.87,.16,.25),vec3(1.,.91,.55),.52+.3*w);
        c*=.42+.66*max(0.,dot(n,normalize(vec3(-.5,.6,.47))));
        c+=vec3(.45,.7,1.)*pow(1.-max(n.z,0.),2.4);
        gl_FragColor=vec4(c,1.);
      }`
  });
  return new T.Mesh(globe,mat);
}
