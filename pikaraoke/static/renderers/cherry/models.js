// Small indexed shapes shared by the stage, lake, flying islands and score show.
export const tau=Math.PI*2;
const {sin,cos}=Math;
function shape(draw){
  const positions=[],normals=[],indices=[];
  const vertex=(x,y,z,a,b,c)=>{
    positions.push(x,y,z);
    const scale=1/Math.hypot(a,b,c);
    normals.push(a*scale,b*scale,c*scale);
    return positions.length/3-1;
  };
  draw(vertex,(...face)=>indices.push(...face));
  return {positions,normals,indices};
}

function ring(){
  return shape((v,f)=>{
    const slices=96, tube=7;
    for(let i=0;i<slices;i++){
      const x=cos(tau*i/slices), y=sin(tau*i/slices);
      for(let j=0;j<tube;j++){
        const c=cos(tau*j/tube), s=sin(tau*j/tube);
        const a=v(x*(1+.021*c),y*(1+.021*c),.021*s,x*c,y*c,s);
        const b=((i+1)%slices)*tube+j,d=(j+1)%tube-j;
        f(a,b,a+d,b,b+d,a+d);
      }
    }
  });
}

function star(){
  return shape((v,f)=>{
    const point=i=>{
      const r=i%2?.47:1,a=Math.PI/2+i*tau/10;
      return [cos(a)*r,sin(a)*r];
    };
    for(let i=0;i<10;i++){
      const [x,y]=point(i), [u,w]=point(i+1);
      const nx=w-y,ny=x-u;
      const a=v(0,0,.34,nx*.5,ny*.5,1);
      v(x,y,.06,nx*.5,ny*.5,1);
      v(u,w,.06,nx*.5,ny*.5,1);
      v(x,y,.06,nx,ny,0);
      v(x,y,-.1,nx,ny,0);
      v(u,w,.06,nx,ny,0);
      v(u,w,-.1,nx,ny,0);
      f(a,a+1,a+2,a+3,a+4,a+5,a+5,a+4,a+6);
    }
  });
}

// Stacked cones form a pine in a single draw. Both end caps are solid.
function taper(pine){
  return shape((v,f)=>{
    for(let k=0;k<(pine?3:1);k++){
      const r=pine?1-k*.2:1, bottom=pine?k*.26:0, top=pine?bottom+.48:1;
      for(let i=0;i<12;i++){
        const a=i*tau/12,b=a+tau/12,c=cos(a),s=sin(a),x=cos(b),y=sin(b);
        const o=v(c*r,bottom,s*r,c,1,s);
        v(x*r,bottom,y*r,x,1,y);
        v(0,top,0,c+x,2,s+y);
        v(0,bottom,0,0,-1,0);
        f(o,o+2,o+1,o,o+1,o+3);
      }
    }
  });
}

export function models(app){
  const geometry=new Map(), materials=new Map();
  const custom={ring,star,pine:()=>taper(true),cone:()=>taper(false)};
  const primitives={ball:{sphere:[1,28,19]},bead:{sphere:[1,12,8]},box:{box:[1,1,1]}};
  // The pinned SDK stages custom shapes at a single scratch address. Pack
  // each shape at the upper end of that arena before registering the next.
  let vertexEnd=2688+8192,indexEnd=1024+6144;
  function register(key){
    if(primitives[key])return app.geometry(primitives[key]);
    const data=custom[key]();
    vertexEnd-=data.positions.length*2;
    indexEnd-=data.indices.length;
    if(vertexEnd<2688 || indexEnd<1024)throw Error("Stage geometry exceeds SDK capacity");
    const id=app.geometry({custom:data});
    app.sf().copyWithin(vertexEnd,2688,2688+data.positions.length*2);
    const si=app.si();
    si.copyWithin(indexEnd,1024,1024+data.indices.length);
    si[64+id]=vertexEnd;
    si[128+id]=indexEnd;
    return id;
  }
  function mesh(key,color,x,y,z,w,h=w,d=w){
    if(!geometry.has(key))geometry.set(key,register(key));
    if(!materials.has(color))materials.set(color,app.material(color));
    return app.mesh({geometry:geometry.get(key),material:materials.get(color),
      position:[x,y,z],scale:[w,h,d]});
  }
  // Local rig with a common pivot. Compose rotation and scale in model space.
  function group(){
    const parts=[];
    function add(key,color,x,y,z,w,h=w,d=w,angle=0){
      const obj=mesh(key,color,x,y,z,w,h,d);
      parts.push({obj,x,y,z,angle});
      return obj;
    }
    function move(x,y,z,roll=0,yaw=0){
      const a=cos(roll),b=sin(roll),c=cos(yaw),s=sin(yaw);
      for(const part of parts){
        const px=part.x*a-part.y*b;
        part.obj.position=[x+c*px+s*part.z,y+part.x*b+part.y*a,z+c*part.z-s*px];
        part.obj.rotation=[0,yaw,roll+part.angle];
      }
    }
    return {add,move,visible:flag=>{for(const p of parts)p.obj.visible=flag;}};
  }
  return {mesh,group};
}
