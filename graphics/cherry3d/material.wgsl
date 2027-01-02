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
