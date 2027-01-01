/** A number as shaders write it. */
export const float = (value: number) =>
  Number.isInteger(value) ? value.toFixed(1) : String(value);

/** Waits for the graphics card without holding up anything, so that the map stays smooth. */
export async function finished(gl: WebGL2RenderingContext) {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
  gl.flush();
  // A message comes back at once, where a timer sleeps for 4 ms at least.
  const { port1, port2 } = new MessageChannel();
  while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED)
    await new Promise((resolve) => {
      port1.onmessage = resolve;
      port2.postMessage(null);
    });
  port1.close();
  gl.deleteSync(sync);
}
