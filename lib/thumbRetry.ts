/**
 * lib/thumbRetry.ts
 *
 * The All sets page shows a real frame of the clip in its video tile. expo-video makes that frame with player.generateThumbnailsAsync(), which answers with an EMPTY
 * list when it is asked before the clip has loaded (the phone's log: "all-sets thumbnail OK at 1.506s in 17ms none": asked once, 17 ms after the player was made, got
 * nothing, never asked again, so the tile stayed black). This asks again, each time a little later and whenever the player says it is ready, until a frame comes
 * (about 8 tries over roughly 10 s), and stops the moment it is told to.
 */
export interface ThumbPlayer {
  generateThumbnailsAsync: (times: number[], opts?: any) => Promise<any[]>;
  addListener?: (event: 'statusChange', cb: (e: { status: string }) => void) => { remove: () => void };
}
export function fetchThumbWithRetry<T = any>(
  player: ThumbPlayer, at: number, onFrame: (frame: T) => void,
  opts: { maxWidth?: number; tries?: number; delayMs?: number; log?: (msg: string) => void } = {},
): () => void {
  const tries = opts.tries ?? 8, delay = opts.delayMs ?? 350;
  let stopped = false, busy = false, n = 0, timer: any = null, done = false;
  const attempt = async () => {
    if (stopped || done || busy) return;
    busy = true; n++;
    const t0 = Date.now();
    try {
      const [frame] = await player.generateThumbnailsAsync([at], { maxWidth: opts.maxWidth ?? 640 });
      if (stopped) return;
      opts.log?.(`all-sets thumbnail try ${n} at ${at}s in ${Date.now() - t0}ms: ${frame ? 'got a frame' : 'none yet'}`);
      if (frame) { done = true; onFrame(frame as T); return; }
    } catch (err) { opts.log?.(`all-sets thumbnail try ${n} failed: ${String(err)}`); }
    finally { busy = false; }
    if (!stopped && !done && n < tries) timer = setTimeout(attempt, delay * n);
  };
  let sub: { remove: () => void } | undefined;
  try { sub = player.addListener?.('statusChange', (e) => { if (e && e.status === 'readyToPlay') void attempt(); }); } catch { /* no status events: the timed retries still run */ }
  void attempt();
  return () => { stopped = true; if (timer) clearTimeout(timer); try { sub?.remove(); } catch { /* gone already */ } };
}
