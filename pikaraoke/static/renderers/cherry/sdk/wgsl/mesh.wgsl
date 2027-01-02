// WGSL of the web runtime's flat-colour meshes (ambient + one directional
// light), matching the WebGL2 program of the JS bridge output for output.
//
// Per-draw data lives in one read-only storage array indexed by
// `instance_index`; its 128-byte element is the runtime's 32-word draw record
// (model, normal matrix, colour, mesh id, blend flag, geometry id), so the
// records are uploaded verbatim. Store records are 64 bytes (4 vec4): the
// affine model in three and colour/draw index in the fourth.
struct Frame {
    vp: mat4x4f, light_dir: vec4f, light_color: vec4f, ambient: vec4f, view: mat4x4f,
    tpar: vec4f, screen: vec4f, ssr_rough: f32, pad: vec3f,
};
struct Draw { model: mat4x4f, n: array<f32, 9>, color: array<f32, 4>, mesh: u32, blend: u32, geom: u32 };
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> draws: array<Draw>;
@group(0) @binding(2) var<storage, read> light_data: array<vec4f>;
@group(0) @binding(3) var<storage, read> shadow_vp: array<mat4x4f>;
@group(0) @binding(4) var<storage, read> shadow_par: array<vec4f>;
@group(0) @binding(5) var smap: texture_depth_2d;
@group(0) @binding(6) var<storage, read> store_records: array<vec4f>;
override LIT: u32 = 0u;
// Set when a punctual light casts shadows; the lookup costs registers even
// on lights that skip it.
override PSHADOW: u32 = 1u;
struct V {
    @builtin(position) pos: vec4f,
    @location(0) normal: vec3f,
    @location(1) @interpolate(flat) color: vec4f,
    @location(2) world: vec3f,
};
@vertex fn vs(@location(0) position: vec3f, @location(1) normal: vec3f,
              @builtin(instance_index) i: u32) -> V {
    return shade(position, normal, i);
}
// One record of the mesh store: the affine model matrix packed in three vec4,
// the three columns of the normal matrix and the colour.
fn shade(position: vec3f, normal: vec3f, i: u32) -> V {
    let m = draws[i].model;
    let n = mat3x3f(
        draws[i].n[0], draws[i].n[1], draws[i].n[2],
        draws[i].n[3], draws[i].n[4], draws[i].n[5],
        draws[i].n[6], draws[i].n[7], draws[i].n[8]);
    var o: V;
    o.normal = n * normal;
    o.color = vec4f(draws[i].color[0], draws[i].color[1], draws[i].color[2], draws[i].color[3]);
    let world = m * vec4f(position, 1.0);
    o.world = world.xyz;
    o.pos = frame.vp * world;
    return o;
}

@vertex fn vs_inst(@location(0) position: vec3f, @location(1) normal: vec3f,
                   @location(2) a0: vec4f, @location(3) a1: vec4f, @location(4) a2: vec4f,
                   @location(5) a6: vec4f) -> V {
    let a = a0.xyz;
    let b = vec3f(a0.w, a1.xy);
    let c = vec3f(a1.zw, a2.x);
    let m = mat4x4f(vec4f(a, 0.0), vec4f(a0.w, a1.xy, 0.0),
                    vec4f(a1.zw, a2.x, 0.0), vec4f(a2.yzw, 1.0));
    var o: V;
    // Cofactor of the affine basis: the inverse transpose up to a positive
    // scale, which the fragment normalisation removes. Cheaper than reading a
    // precomputed normal matrix per vertex.
    let cof = mat3x3f(cross(b, c), cross(c, a), cross(a, b));
    let det = dot(a, cross(b, c));
    o.normal = cof * normal * select(1.0, -1.0, det < 0.0);
    o.color = a6;
    let world = m * vec4f(position, 1.0);
    o.world = world.xyz;
    o.pos = frame.vp * world;
    return o;
}

// GPU-driven draw: `slot` comes from the compacted visible list written by the
// cull compute pass; the 64-byte record lives in `store_records` (4 vec4/slot).
@vertex fn vs_indirect(@location(0) position: vec3f, @location(1) normal: vec3f,
                       @location(9) @interpolate(flat) slot: u32) -> V {
    let base = slot * 4u;
    let a0 = store_records[base];
    let a1 = store_records[base + 1u];
    let a2 = store_records[base + 2u];
    let a = a0.xyz;
    let b = vec3f(a0.w, a1.xy);
    let c = vec3f(a1.zw, a2.x);
    let m = mat4x4f(vec4f(a, 0.0), vec4f(a0.w, a1.xy, 0.0),
                    vec4f(a1.zw, a2.x, 0.0), vec4f(a2.yzw, 1.0));
    var o: V;
    let cof = mat3x3f(cross(b, c), cross(c, a), cross(a, b));
    let det = dot(a, cross(b, c));
    o.normal = cof * normal * select(1.0, -1.0, det < 0.0);
    o.color = store_records[base + 3u];
    let world = m * vec4f(position, 1.0);
    o.world = world.xyz;
    o.pos = frame.vp * world;
    return o;
}
fn srgb(c: vec3f) -> vec3f {
    return select(1.055 * pow(c, vec3f(0.4166666667)) - 0.055,
                  c * 12.92, c <= vec3f(0.0031308));
}
// Club Orbit. The two procedural materials carry their selector, height and time as RGB.
fn starHash(p: vec2f) -> f32 {
    let q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
    let r = q + dot(q, q.yzx + 33.33);
    return fract((r.x + r.y) * r.z);
}
fn mist(p: vec2f) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    return mix(mix(starHash(i), starHash(i + vec2f(1, 0)), u.x),
               mix(starHash(i + vec2f(0, 1)), starHash(i + vec2f(1, 1)), u.x), u.y);
}
fn orbit(c: vec3f, normal: vec3f, pixel: vec2f) -> vec3f {
    let t = c.b;
    if c.r > 11.0 {
        let n = normalize(normal);
        let band = mist(n.xy * 4.0 + vec2f(t * 0.12, 0));
        let rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.2);
        return mix(vec3f(0.031,0.006,0.18), vec3f(1.0,0.075,0.42),
                   sin(n.y * 4.8 + n.x * 1.2 + band * 1.5) * 0.38 + 0.49)
            + vec3f(0.55,1.8,3.2) * rim;
    }
    let p = pixel / c.g + vec2f(t * 0.011, 0);
    let gas = mist(p * 3.4);
    let wisps = mist(p * 9.5 + gas);
    let dust = mist(p * 25.0 + wisps);
    let trail = abs(p.y - 0.25 - p.x * 0.29 + gas * 0.47 - wisps * 0.22 + dust * 0.065);
    let haze = pow(1.0 - smoothstep(0.0, 0.56, trail), 2.0);
    return vec3f(0.002,0.004,0.024) + haze * (0.12 + dust * 0.21)
        * mix(vec3f(0.4,0.01,0.87), vec3f(0.01,0.63,0.85), smoothstep(0.12,0.74,wisps));
}
// Shared by WebGL and WebGPU. Use one local per line and vector constructors
// with explicit float arguments so vendor.py can also emit the WGSL body.
fn scenery(uv: vec2f, t: f32, id: f32, normal: vec3f) -> vec3f {
    var p = uv - vec2f(0.888889, 0.0);
    if (id >= 40.0) {
        var n = normalize(normal);
        var stripe = smoothstep(-0.08, 0.08, cos(12.0 * asin(clamp(n.x,-1.0,1.0))));
        var dye = mix(vec3f(0.94,0.024,0.1),vec3f(0.018,0.65,0.78),step(40.5,id));
        var silk = mix(dye,vec3f(1.0,0.74,0.38),stripe);
        return silk * (0.39+0.67*max(0.0,dot(n,vec3f(-0.47,0.56,0.68)))) + vec3f(0.94,0.27,0.04)*pow(1.0-abs(n.y),11.0)*0.36;
    }
    if (id < 3.0 || id > 8.5) {
        var x = abs(p.x);
        var y = p.y;
        var glow = exp(-2.4*length(p-vec2f(0.0,0.55)));
        var neon = mix(vec3f(0.03,0.83,1.0),vec3f(1.0,0.024,0.31),0.5+0.49*sin(5.0*p.x+t*0.61+id));
        var stage = vec3f(0.009,0.003,0.04) + vec3f(0.19,0.024,0.43)*glow;
        var beam = (x-0.64+0.8*y*sin(t*0.7+id+p.x*0.33))/(0.03+y*0.29);
        var fan = (x-0.37+0.32*y*cos(1.32*t+id))/(0.02+y*0.13);
        stage += neon*(exp(-beam*beam)+exp(-fan*fan))*0.5*(1.0-y);
        if (y>0.72) {
            var grid = abs(fract(vec2f(p.x*7.2,0.8)/(y-0.56)+vec2f(0.0,t*0.6))-vec2f(0.5));
            stage = (stage+neon*smoothstep(0.455,0.499,max(grid.x,grid.y)))*0.28;
        }
        return stage;
    }
    var night = step(4.5,id) - step(5.5,id) + step(6.5,id);
    var rose = step(3.5,id)*(1.0-night);
    var lake = 1.0-step(5.5,id);
    var water = lake*step(0.59,p.y);
    var ripples = mist(vec2f(p.x*12.0+t*0.26,p.y*200.0+t*1.5))-0.5;
    var depth = max(0.0,p.y-0.59);
    var q = p+vec2f(0.12*ripples*depth,-depth*2.0+ripples*(0.018+depth*0.16))*water;
    var x = q.x + sin(t*0.19)*0.038;
    var y = q.y;
    var high = mix(vec3f(0.022,0.38,0.95),vec3f(0.29,0.086,0.73),rose);
    high = mix(high,vec3f(0.002,0.006,0.055),night);
    var low = mix(vec3f(0.62,0.98,1.1),vec3f(1.38,0.39,0.105),rose);
    low = mix(low,vec3f(0.14,0.23,0.57),night);
    var sky = mix(high,low,smoothstep(-0.12,0.6,y));
    var haze = mist(vec2f(x*3.0+t*0.025,y*8.0));
    var vapor = mist(vec2f(x*7.3+t*0.046,y*20.0)+vec2f(haze));
    var tufts = mist(vec2f(x*16.0,y*42.0)+vec2f(vapor));
    var cloud = smoothstep(0.53,0.76,haze*0.48+vapor*0.34+tufts*0.18);
    var aurora = y-0.21-sin(x*5.3+t*0.31)*0.07-0.084*haze;
    sky += night*vec3f(0.03,0.62,0.54)*exp(-abs(aurora)*14.0)*(0.29+0.71*mist(vec2f(x*75.0+t*0.7,y*1.4)));
    sky = mix(sky,mix(vec3f(1.35,1.27,1.16),low,0.65-haze*0.5),cloud*(0.76-0.58*night));
    var sx = mix(-0.45,0.47,rose);
    var sun = length(vec2f(x-sx,y-0.27));
    var rays = mix(vec3f(1.4,0.8,0.32),vec3f(0.41,0.67,1.0),night);
    sky += (0.6*exp(-9.0*sun)+2.6*(1.0-smoothstep(0.055,0.059,sun)))*rays;
    if (lake>0.5) {
        var rough = mist(vec2f(x*34.0,11.0))+0.51*mist(vec2f(x*78.0,8.0));
        var ridge = 0.5-abs(x)*0.24-0.09*sin(12.0*x+4.0)-rough*0.057;
        var ice = 1.0-smoothstep(0.015,0.03,y-ridge+0.034*sin(54.0*x));
        var peaks = mix(vec3f(0.115,0.15,0.34),low*1.14,ice);
        sky = mix(sky,peaks,smoothstep(ridge,ridge+0.004,y));
        var shore = 0.54-0.13*abs(x)-0.09*mist(vec2f(x*6.0,0.0))-rough*0.009;
        sky = mix(sky,vec3f(0.014,0.096,0.127)*(1.0-0.64*night),smoothstep(shore,shore+0.002,y));
        if (water>0.5) {
            var deep = mix(vec3f(0.003,0.23,0.29),vec3f(0.004,0.018,0.095),night);
            var glint = exp(-abs(x-sx)*14.0)*smoothstep(0.16,0.4,ripples);
            sky = mix(sky,deep,0.31+depth*1.31)+glint*rays*1.6+deep*ripples*0.43;
        }
    } else {
        var bank = smoothstep(0.56,0.91,y+0.21*(haze+vapor-1.0));
        sky = mix(sky,vec3f(0.45,0.23,0.64)*tufts + low*(0.47+0.34*haze),bank);
    }
    return sky;
}

fn lit_rgb(v: V) -> vec3f {
    if v.color.r >= 20.0 {
        return scenery(v.pos.xy / v.color.g, v.color.b, v.color.r-20.0, v.normal);
    }
    if v.color.r > 9.0 {
        return orbit(v.color.rgb, v.normal, v.pos.xy);
    }
    let n = normalize(v.normal);
    let d = max(dot(n, normalize(frame.light_dir.xyz)), 0.0);
    return v.color.rgb * (frame.ambient.rgb + frame.light_color.rgb * d);
}
// ---- Punctual and cascade lighting of GLSL_WEB_LIGHTS_DECL / _LOOP ----
fn lit_pow4(x: f32) -> f32 { let y = x * x; return y * y; }
fn lit_tap(at: vec2i, hi: vec2i, reference: f32) -> f32 {
    return select(0.0, 1.0, reference <= textureLoad(smap, clamp(at, vec2i(0), hi), 0));
}
fn lit_shadow_pcf(sp: vec4f, origin: vec2f, scale: f32, bias: f32) -> f32 {
    let sc = sp.xyz / sp.w;
    if abs(sc.x) > 1.0 || abs(sc.y) > 1.0 || sc.z < 0.0 || sc.z > 1.0 { return 1.0; }
    let size = vec2f(textureDimensions(smap));
    let p = vec2f((origin.x + (sc.x * 0.5 + 0.5) * scale) * size.x,
                  (1.0 - origin.y - scale + (0.5 - sc.y * 0.5) * scale) * size.y);
    let off = vec2f(scale * max(shadow_par[0].y, 1.0));
    let reference = sc.z * 0.5 + 0.5 - bias;
    let hi = vec2i(size) - vec2i(1);
    // A full 512 slot at the default radius reads the four texels around p.
    // Point faces are smaller: a texel-wide footprint would cross faces.
    let linear = off.x == 0.5;
    let lo = select(p - off, p - vec2f(0.5), linear);
    let up = select(p + off, p + vec2f(0.5), linear);
    let s00 = lit_tap(vec2i(lo), hi, reference);
    let s10 = lit_tap(vec2i(vec2f(up.x, lo.y)), hi, reference);
    let s01 = lit_tap(vec2i(vec2f(lo.x, up.y)), hi, reference);
    let s11 = lit_tap(vec2i(up), hi, reference);
    // Bilinear comparison, as in the GL shader.
    if linear {
        let w = fract(lo);
        return mix(mix(s00, s10, w.x), mix(s01, s11, w.x), w.y);
    }
    let corners = s00 + s10 + s01 + s11;
    if off.x < 0.5 && (corners == 0.0 || corners == 4.0) { return corners * 0.25; }
    return (corners + lit_tap(vec2i(p), hi, reference)
        + lit_tap(vec2i(p - vec2f(off.x, 0.0)), hi, reference)
        + lit_tap(vec2i(p + vec2f(off.x, 0.0)), hi, reference)
        + lit_tap(vec2i(p - vec2f(0.0, off.y)), hi, reference)
        + lit_tap(vec2i(p + vec2f(0.0, off.y)), hi, reference)) / 9.0;
}
fn lit_cascade_sample(world: vec3f, c: i32) -> f32 {
    return lit_shadow_pcf(shadow_vp[c] * vec4f(world, 1.0), vec2f(f32(c) * 0.5, 0.0),
        0.5, shadow_par[0].x);
}
fn lit_directional_shadow(world: vec3f) -> f32 {
    if shadow_par[1].z < 0.5 || shadow_par[0].w < 0.5 { return 1.0; }
    // GL's simple lit program leaves `cp` at its zero default.
    let depth = dot(world, shadow_par[4].xyz) / shadow_par[4].w;
    let s0 = lit_cascade_sample(world, 0);
    if shadow_par[1].z < 1.5 { return s0; }
    let split = shadow_par[1].x;
    let margin = max(0.25 * split * split, 0.005);
    let fade = smoothstep(split - margin * 0.5, split + margin * 0.5, depth);
    let s1 = lit_cascade_sample(world, 1);
    return clamp((mix(s0, s1, fade) - 0.03) * 1.03, 0.0, 1.0);
}
fn lit_punctual_shadow(world: vec3f, light_pos: vec3f, kind: f32) -> f32 {
    if kind < 0.5 { return 1.0; }
    if kind < 1.5 {
        if shadow_par[2].w < 0.5 { return 1.0; }
        return lit_shadow_pcf(shadow_vp[2] * vec4f(world, 1.0), vec2f(0.0, 0.5),
            0.5, shadow_par[2].x);
    }
    if shadow_par[3].w < 0.5 { return 1.0; }
    let d = world - light_pos;
    let ad = abs(d);
    var face = 0;
    if ad.x >= ad.y && ad.x >= ad.z { face = select(1, 0, d.x >= 0.0); }
    else if ad.y >= ad.x && ad.y >= ad.z { face = select(3, 2, d.y >= 0.0); }
    else { face = select(5, 4, d.z >= 0.0); }
    let origin = vec2f(0.5 + f32(face % 3) * (170.0 / 1024.0),
                      0.5 + f32(face / 3) * (170.0 / 1024.0));
    return lit_shadow_pcf(shadow_vp[3 + face] * vec4f(world, 1.0),
        origin, 170.0 / 1024.0, shadow_par[3].x);
}
fn lit_one(world: vec3f, n: vec3f, li: u32) -> vec3f {
    let lp = light_data[li];
    let lc4 = light_data[256u + li];
    let ld4 = light_data[512u + li];
    let lpar4 = light_data[768u + li];
    let lv = lp.xyz - world;
    let dist = length(lv);
    let l = lv / max(dist, 1e-6);
    // Decay 2 (the physical default) is d2 itself: no pow per light.
    var att = 1.0 / max(dist * dist, 0.01);
    if ld4.w != 2.0 { att = 1.0 / max(pow(dist, ld4.w), 0.01); }
    if lp.w > 0.0 {
        let wnd = clamp(1.0 - lit_pow4(dist / lp.w), 0.0, 1.0);
        att *= wnd * wnd;
    }
    if lc4.w > 0.5 {
        att *= smoothstep(lpar4.x, lpar4.y, dot(l, normalize(ld4.xyz)));
    }
    var irr = clamp(dot(n, l), 0.0, 1.0) * lc4.rgb * att;
    if PSHADOW != 0u { irr *= lit_punctual_shadow(world, lp.xyz, lpar4.z); }
    return irr;
}
fn lit_all(world: vec3f, n: vec3f, frag: vec2f) -> vec3f {
    var lit = vec3f(0.0);
    let count = u32(frame.tpar.w + 0.5);
    if count == 0u { return lit; }
    if frame.tpar.z > 0.5 {
        let gl_frag = vec2f(frag.x, frame.screen.y - frag.y);
        let tile = vec2i(floor(gl_frag / frame.tpar.z));
        let tid = u32(clamp(tile.y, 0, i32(frame.tpar.y) - 1)) * u32(frame.tpar.x)
                + u32(clamp(tile.x, 0, i32(frame.tpar.x) - 1));
        let row = 4u + tid / 64u;
        let base = (tid % 64u) * 4u;
        let words = (count + 23u) / 24u;
        for (var w = 0u; w < words; w++) {
            var bits = u32(i32(light_data[row * 256u + base + w / 4u][w & 3u]));
            loop {
                if bits == 0u { break; }
                let low = bits & (~bits + 1u);
                bits ^= low;
                let li = w * 24u + (31u - countLeadingZeros(low));
                lit += lit_one(world, n, li);
            }
        }
    } else {
        for (var li = 0u; li < count; li++) {
            lit += lit_one(world, n, li);
        }
    }
    return lit;
}
fn lit_color(v: V, frag: vec2f) -> vec3f {
    let n = normalize(v.normal);
    let d = max(dot(n, normalize(frame.light_dir.xyz)), 0.0);
    var lit = frame.ambient.rgb + frame.light_color.rgb * d
            * lit_directional_shadow(v.world);
    lit += lit_all(v.world, n, frag);
    return srgb(clamp(v.color.rgb * lit, vec3f(0.0), vec3f(1.0)));
}
@fragment fn fs(v: V) -> @location(0) vec4f {
    if LIT != 0u { return vec4f(lit_color(v, v.pos.xy), v.color.a); }
    return vec4f(clamp(lit_rgb(v), vec3f(0.0), vec3f(1.0)), v.color.a);
}
/// Linear HDR colour of the simple scene, used as input of the post chain.
@fragment fn fs_linear(v: V) -> @location(0) vec4f {
    if LIT != 0u { return vec4f(lit_color(v, v.pos.xy), v.color.a); }
    return vec4f(max(lit_rgb(v), vec3f(0.0)), v.color.a);
}
/// View-space normal pre-pass for SSAO/SSR (RGB = n * 0.5 + 0.5, A = roughness).
@fragment fn fs_normal(v: V, @builtin(front_facing) front: bool) -> @location(0) vec4f {
    var n = normalize(mat3x3f(frame.view[0].xyz, frame.view[1].xyz, frame.view[2].xyz)
                    * normalize(v.normal));
    if !front { n = -n; }
    return vec4f(n * 0.5 + 0.5, clamp(frame.ssr_rough, 0.0, 1.0));
}
