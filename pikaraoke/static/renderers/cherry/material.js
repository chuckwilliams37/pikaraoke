// Same procedural materials as graphics/cherry3d/material.wgsl, in the GL HDR pass.
import {scenery} from "./scenery.js";
const material = `
float starHash(vec2 p) {
  vec3 q=fract(p.xyx*vec3(0.1031,0.1030,0.0973));
  vec3 r=q+dot(q,q.yzx+33.33);
  return fract((r.x+r.y)*r.z);
}
float mist(vec2 p) {
  vec2 i=floor(p), f=fract(p), u=f*f*(3.0-2.0*f);
  return mix(mix(starHash(i),starHash(i+vec2(1,0)),u.x),
             mix(starHash(i+vec2(0,1)),starHash(i+vec2(1,1)),u.x),u.y);
}
${scenery}
vec3 orbit(vec3 c, vec3 normal) {
  if(c.r>=20.0) return scenery(vec2(gl_FragCoord.x/c.g,1.0-gl_FragCoord.y/c.g),c.b,c.r-20.0,normal);
  float t=c.b;
  if(c.r>11.0) {
    vec3 n=normalize(normal);
    float band=mist(n.xy*4.0+vec2(t*0.12,0));
    float rim=pow(1.0-clamp(n.z,0.0,1.0),2.2);
    return mix(vec3(0.031,0.006,0.18),vec3(1.0,0.075,0.42),
               sin(n.y*4.8+n.x*1.2+band*1.5)*0.38+0.49)+vec3(0.55,1.8,3.2)*rim;
  }
  vec2 p=vec2(gl_FragCoord.x/c.g+t*0.011,1.0-gl_FragCoord.y/c.g);
  float gas=mist(p*3.4), wisps=mist(p*9.5+gas), dust=mist(p*25.0+wisps);
  float trail=abs(p.y-0.25-p.x*0.29+gas*0.47-wisps*0.22+dust*0.065);
  float haze=pow(1.0-smoothstep(0.0,0.56,trail),2.0);
  return vec3(0.002,0.004,0.024)+haze*(0.12+dust*0.21)
    *mix(vec3(0.4,0.01,0.87),vec3(0.01,0.63,0.85),smoothstep(0.12,0.74,wisps));
}
`;
export function orbitShader(source) {
  for(const name of ["bc","v_color"]) {
    const lighting=name+".rgb * (amb + lc * d)";
    if(source.includes(lighting))
      return source.replace("void main()",material+"\nvoid main()")
        .replace(lighting,"("+name+".r > 9.0 ? orbit("+name+".rgb,v_normal) : "+lighting+")");
  }
  return source;
}
