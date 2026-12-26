// A theme can decorate any combination of worlds. Its roots follow the existing
// animation rig (heads, islands, etc). Build once on demand and reuse on return.
import {Group} from "three";
import {christmas} from "./christmas.js";

const seasons = new Map([["christmas", christmas]]);

export function seasonLayer(world, anchors) {
  const built = new Map();
  let current, active;
  return (time, mode, film) => {
    const id = document.documentElement.dataset.clubSeason;
    if (id !== current) {
      if (active) for (const root of active.roots) root.visible = false;
      current = id;
      active = built.get(id);
      const decorate = seasons.get(id)?.[world];
      if (!active && decorate) {
        const roots = [];
        const attach = parent => {
          const root = new Group();
          root.name = id;
          roots.push(root);
          parent.add(root);
          return root;
        };
        active = {roots, draw:decorate(anchors, attach)};
        built.set(id, active);
      }
      if (active) for (const root of active.roots) root.visible = true;
    }
    active?.draw(time, mode, film);
  };
}
