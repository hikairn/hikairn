import type { GroundSource } from "@rando/scene";
import { wrap } from "comlink";
import type { GroundApi } from "./ground.worker.ts";
import { followPhotos, shownPhoto } from "./photos.ts";

const { heights, cover, buildings } = wrap<GroundApi>(new Worker(new URL("./ground.worker.ts", import.meta.url), { type: "module" }));

/** All that the scene asks about the world, read in the background. */
export const groundSource: GroundSource = { heights, cover, buildings, photo: shownPhoto, followPhotos };
