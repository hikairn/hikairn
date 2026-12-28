import { expose } from "comlink";
import { findPhotoSun } from "./photoSun.ts";

export type PhotoSunApi = typeof findPhotoSun;
expose(findPhotoSun);
