// Port of graphics/threeblood/orbit.blood with the Club's installed Three.js r180.
import * as three from 'three/webgpu'
import * as tsl from 'three/tsl'
import {bloom} from './BloomNode.js'
import {frame,error,due} from '../probe.js'
async function run(width,height) {
    const forceWebGL=new URLSearchParams(location.search).get("api")==="gl"
    const canvas=document.querySelector("canvas")
    let device, fallback=false
    if (!forceWebGL) {
        const adapter=await navigator.gpu?.requestAdapter()
        if (!adapter) throw Error("No WebGPU adapter")
        fallback=adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false
        const {FEATURES}=await import("../blood/app.js")
        device=await adapter.requestDevice({requiredFeatures:FEATURES.filter(name=>adapter.features.has(name))})
        device.lost.then(()=>error("lost"))
        device.onuncapturederror=e=>error(e.error.message)
    } else if (!canvas.getContext("webgl2",{antialias:true}) &&
               !canvas.getContext("webgl2",{antialias:false})) {
        throw Error("WebGL2 unavailable")
    }
    const camera = new three.PerspectiveCamera(50, width / height, 0.1, 250)
    camera.position.set(0, 1.5, 15)
    const scene = new three.Scene()
    const sky = new three.Group()
    scene.add(sky)
    const clouds = new three.MeshBasicNodeMaterial({ side: three.DoubleSide })
    const uv = tsl.positionLocal.mul(0.026)
    const gas = tsl.mx_noise_float(uv.add(tsl.time.mul(0.013)), 1, 0)
    const wisps = tsl.mx_noise_float(uv.mul(3.5).add(gas), 1, 0)
    const dusty = tsl.mx_noise_float(uv.mul(16.0).add(wisps), 1, 0)
    const trail = uv.y.add(uv.x.mul(0.31)).sub(gas.mul(0.72)).add(wisps.mul(0.24)).add(dusty.mul(0.08)).abs()
    const mist = tsl.float(1).sub(tsl.smoothstep(0, 1.55, trail)).pow(2)
    const tint = tsl.mix(tsl.color("#4d1280"),tsl.color("#00a2bd"),tsl.smoothstep(-0.4, 0.6, wisps.sub(gas)))
    clouds.colorNode = tsl.color("#070929").add(tint.mul(mist).mul(gas.mul(0.55).add(0.8)))
    sky.add(new three.Mesh(new three.SphereGeometry(132, 64, 48), clouds))
    const material = new three.MeshBasicNodeMaterial()
    const angle = tsl.range(0, Math.PI * 2.0)
    const r = tsl.range(22, 110)
    material.positionNode = tsl.positionLocal.mul(tsl.range(0.15, 1.3)).add(tsl.vec3(tsl.cos(angle).mul(r), tsl.range(-42, 45), tsl.sin(angle).mul(r)))
    material.colorNode = tsl.mix(tsl.color("#8dccff"), tsl.color("#ffe3bb"), tsl.range(0, 1)).mul(tsl.sin(tsl.time.add(angle)).mul(0.9).add(1.4))
    const stars = new three.InstancedMesh(new three.SphereGeometry(0.055, 6, 4), material, 5000)
    stars.frustumCulled = false
    sky.add(stars)
    const rings = new three.Group()
    scene.add(rings)
    const planet = new three.MeshBasicNodeMaterial()
    const pos = tsl.positionLocal
    const band = tsl.mx_noise_float(pos.mul(0.55).add(tsl.time.mul(0.12)), 1, 0)
    const shine = tsl.normalView.z.oneMinus().pow(2).mul(1.8)
    planet.colorNode = tsl.mix(tsl.color("#31136a"),tsl.color("#f251a8"),tsl.sin(pos.y.mul(2.7).add(band.mul(3))).mul(0.38).add(0.48)).add(tsl.color("#71eaff").mul(shine))
    rings.add(new three.Mesh(new three.SphereGeometry(2.3, 64, 48), planet))
    for (let i=0;i<14;i++) {
        const n = i
        const neon = new three.MeshBasicNodeMaterial()
        neon.colorNode = tsl.mix(tsl.color("#31ecff"), tsl.color("#ff9f24"), tsl.float(n / 13.0)).mul(tsl.sin(tsl.time.mul(2).add(n)).mul(0.45).add(1.05))
        const ring = new three.Mesh(new three.TorusGeometry(2.95 + 0.107 * n, 0.029, 8, 128), neon)
        ring.rotation.x = 1.28
        rings.add(ring)
    }
    const renderer = new three.WebGPURenderer({ canvas, antialias:true, device, forceWebGL })
    await renderer.init()
    if (forceWebGL) device=renderer.backend.gl
    else if (!renderer.backend.isWebGPUBackend) throw Error("Requires WebGPU for a fair comparison")
    addEventListener("pagehide",()=>{
      renderer.dispose()
      if(forceWebGL) device.getExtension("WEBGL_lose_context")?.loseContext()
      else device.destroy()
    })
    renderer.setSize(width, height)
    const pipeline = new three.PostProcessing(renderer)
    const color = tsl.pass(scene, camera).getTextureNode("output")
    pipeline.outputNode = color.add(bloom(color, 0.55, 0.5, 0.65))

    addEventListener('resize',()=>{
      camera.aspect=innerWidth/innerHeight
      camera.updateProjectionMatrix()
      renderer.setSize(innerWidth,innerHeight)
    })
    async function tick(time){
      if(!due(time)) return requestAnimationFrame(tick)
      const t=time/1000
      rings.rotation.z=.36+Math.sin(t*.54)*.21
      rings.rotation.x=Math.cos(t*.81)*.25
      rings.position.set(5.3+Math.cos(t*.62)*.85, 2.35+Math.sin(t*.75)*.65, 0)
      sky.rotation.y=t*.04
      sky.rotation.z=t*.011
      pipeline.render()
      if(await frame(device,fallback)) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
}
run(innerWidth,innerHeight).catch(e=>error(e.message))
