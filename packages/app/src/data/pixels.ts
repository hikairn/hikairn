import { loadPixels } from "@hikairn/pixels";
import { once } from "./memory.ts";

export const pixels = once(loadPixels);
