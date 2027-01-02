// Generated from graphics/cherry3d/worlds.glsl by vendor.py
export const scenery = `// Shared by WebGL and WebGPU. Use one local per line and vector constructors
// with explicit float arguments so vendor.py can also emit the WGSL body.
vec3 scenery(vec2 uv, float t, float id, vec3 normal) {
    vec2 p = uv - vec2(0.888889, 0.0);
    if (id >= 40.0) {
        vec3 n = normalize(normal);
        float stripe = smoothstep(-0.08, 0.08, cos(12.0 * asin(clamp(n.x,-1.0,1.0))));
        vec3 dye = mix(vec3(0.94,0.024,0.1),vec3(0.018,0.65,0.78),step(40.5,id));
        vec3 silk = mix(dye,vec3(1.0,0.74,0.38),stripe);
        return silk * (0.39+0.67*max(0.0,dot(n,vec3(-0.47,0.56,0.68)))) + vec3(0.94,0.27,0.04)*pow(1.0-abs(n.y),11.0)*0.36;
    }
    if (id < 3.0 || id > 8.5) {
        float x = abs(p.x);
        float y = p.y;
        float glow = exp(-2.4*length(p-vec2(0.0,0.55)));
        vec3 neon = mix(vec3(0.03,0.83,1.0),vec3(1.0,0.024,0.31),0.5+0.49*sin(5.0*p.x+t*0.61+id));
        vec3 stage = vec3(0.009,0.003,0.04) + vec3(0.19,0.024,0.43)*glow;
        float beam = (x-0.64+0.8*y*sin(t*0.7+id+p.x*0.33))/(0.03+y*0.29);
        float fan = (x-0.37+0.32*y*cos(1.32*t+id))/(0.02+y*0.13);
        stage += neon*(exp(-beam*beam)+exp(-fan*fan))*0.5*(1.0-y);
        if (y>0.72) {
            vec2 grid = abs(fract(vec2(p.x*7.2,0.8)/(y-0.56)+vec2(0.0,t*0.6))-vec2(0.5));
            stage = (stage+neon*smoothstep(0.455,0.499,max(grid.x,grid.y)))*0.28;
        }
        return stage;
    }
    float night = step(4.5,id) - step(5.5,id) + step(6.5,id);
    float rose = step(3.5,id)*(1.0-night);
    float lake = 1.0-step(5.5,id);
    float water = lake*step(0.59,p.y);
    float ripples = mist(vec2(p.x*12.0+t*0.26,p.y*200.0+t*1.5))-0.5;
    float depth = max(0.0,p.y-0.59);
    vec2 q = p+vec2(0.12*ripples*depth,-depth*2.0+ripples*(0.018+depth*0.16))*water;
    float x = q.x + sin(t*0.19)*0.038;
    float y = q.y;
    vec3 high = mix(vec3(0.022,0.38,0.95),vec3(0.29,0.086,0.73),rose);
    high = mix(high,vec3(0.002,0.006,0.055),night);
    vec3 low = mix(vec3(0.62,0.98,1.1),vec3(1.38,0.39,0.105),rose);
    low = mix(low,vec3(0.14,0.23,0.57),night);
    vec3 sky = mix(high,low,smoothstep(-0.12,0.6,y));
    float haze = mist(vec2(x*3.0+t*0.025,y*8.0));
    float vapor = mist(vec2(x*7.3+t*0.046,y*20.0)+vec2(haze));
    float tufts = mist(vec2(x*16.0,y*42.0)+vec2(vapor));
    float cloud = smoothstep(0.53,0.76,haze*0.48+vapor*0.34+tufts*0.18);
    float aurora = y-0.21-sin(x*5.3+t*0.31)*0.07-0.084*haze;
    sky += night*vec3(0.03,0.62,0.54)*exp(-abs(aurora)*14.0)*(0.29+0.71*mist(vec2(x*75.0+t*0.7,y*1.4)));
    sky = mix(sky,mix(vec3(1.35,1.27,1.16),low,0.65-haze*0.5),cloud*(0.76-0.58*night));
    float sx = mix(-0.45,0.47,rose);
    float sun = length(vec2(x-sx,y-0.27));
    vec3 rays = mix(vec3(1.4,0.8,0.32),vec3(0.41,0.67,1.0),night);
    sky += (0.6*exp(-9.0*sun)+2.6*(1.0-smoothstep(0.055,0.059,sun)))*rays;
    if (lake>0.5) {
        float rough = mist(vec2(x*34.0,11.0))+0.51*mist(vec2(x*78.0,8.0));
        float ridge = 0.5-abs(x)*0.24-0.09*sin(12.0*x+4.0)-rough*0.057;
        float ice = 1.0-smoothstep(0.015,0.03,y-ridge+0.034*sin(54.0*x));
        vec3 peaks = mix(vec3(0.115,0.15,0.34),low*1.14,ice);
        sky = mix(sky,peaks,smoothstep(ridge,ridge+0.004,y));
        float shore = 0.54-0.13*abs(x)-0.09*mist(vec2(x*6.0,0.0))-rough*0.009;
        sky = mix(sky,vec3(0.014,0.096,0.127)*(1.0-0.64*night),smoothstep(shore,shore+0.002,y));
        if (water>0.5) {
            vec3 deep = mix(vec3(0.003,0.23,0.29),vec3(0.004,0.018,0.095),night);
            float glint = exp(-abs(x-sx)*14.0)*smoothstep(0.16,0.4,ripples);
            sky = mix(sky,deep,0.31+depth*1.31)+glint*rays*1.6+deep*ripples*0.43;
        }
    } else {
        float bank = smoothstep(0.56,0.91,y+0.21*(haze+vapor-1.0));
        sky = mix(sky,vec3(0.45,0.23,0.64)*tufts + low*(0.47+0.34*haze),bank);
    }
    return sky;
}
`;
