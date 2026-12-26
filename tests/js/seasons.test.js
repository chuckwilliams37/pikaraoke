import {it, expect, afterEach} from "vitest";
import {Group, MeshBasicMaterial} from "three";
import {seasonLayer} from "../../graphics/seasons.js";

const page = document.documentElement.dataset;
afterEach(() => { delete page.clubSeason; });

it.each(["concert","valley","skyway"])("switches %s decorations in place and reuses the rig", family => {
  const world = new Group();
  function anchor(){
    const node = new Group();
    world.add(node);
    return node;
  }
  const props = {
    world, stage:world, robots:[{head:anchor(), crown:anchor(), side:1}],
    arches:[{material:new MeshBasicMaterial()}], saturn:anchor(), record:anchor(), medal:anchor(),
    ducks:[{duck:anchor()}], islands:[{base:anchor()}], balloons:[anchor()],
    theater:anchor(), panel:anchor()
  };
  const draw = seasonLayer(family, props);
  const roots = () => world.getObjectsByProperty("name","christmas");
  draw(1,0);
  expect(roots()).toHaveLength(0);
  page.clubSeason="christmas";
  draw(2,0);
  draw(3,1,true);
  draw(4,2);
  const first = roots();
  expect(first.length).toBeGreaterThan(0);
  world.updateMatrixWorld();
  world.traverse(node=>{
    expect(node.matrixWorld.elements.every(Number.isFinite)).toBe(true);
    if (node.geometry) expect(node.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
    if (node.isInstancedMesh) expect(node.instanceMatrix.array.every(Number.isFinite)).toBe(true);
  });
  page.clubSeason="off";
  draw(5,0);
  expect(first.every(r=>!r.visible)).toBe(true);
  page.clubSeason="christmas";
  draw(6,0);
  expect(roots().map(r=>r.id)).toEqual(first.map(r=>r.id));
  expect(first.every(r=>r.visible)).toBe(true);
});
