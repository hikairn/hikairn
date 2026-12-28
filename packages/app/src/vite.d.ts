declare module "*?url" {
  const url: string;
  export default url;
}

interface ImportMeta {
  env: { PUBLIC_ESRI_KEY: string };
}
