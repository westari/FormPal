/**
 * lib/progressPhotos.ts
 *
 * Progress photos, stored ON THE DEVICE (the photo file copied into the app's
 * document folder + an index in AsyncStorage). Saving never depends on the
 * network or being signed in — the old flow uploaded straight to Supabase and
 * reported "Couldn't save photo" whenever that failed. The cloud upload is now
 * a best-effort extra (see app/progress-photo-screen.tsx), never the save.
 *
 * Each photo also gets a small 3:4 thumbnail (data: URI) made with Skia, so the
 * Progress tab's WebView can show it without loading a multi-megabyte photo.
 * If a thumbnail can't be made the photo is still saved (thumb: null).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';

export type PhotoPose = 'front' | 'side' | 'back';

export interface ProgressPhoto {
  id:    string;
  ts:    number;        // when it was taken (epoch ms)
  pose:  PhotoPose;
  uri:   string;        // file:// path of the full-size copy in the document folder
  thumb: string | null; // small JPEG data: URI
}

export const PROGRESS_PHOTOS_KEY = 'formpal_progress_photos';
const THUMB_W = 240;
const THUMB_H = 320;

export async function listProgressPhotos(): Promise<ProgressPhoto[]> {
  try {
    const raw = await AsyncStorage.getItem(PROGRESS_PHOTOS_KEY);
    const arr = raw ? (JSON.parse(raw) as ProgressPhoto[]) : [];
    return arr.filter(p => p && p.id && p.uri).sort((a, b) => b.ts - a.ts);
  } catch {
    return [];
  }
}

async function makeThumb(fileUri: string): Promise<string | null> {
  try {
    // required lazily so a build without Skia linked can still save photos
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Skia, ImageFormat } = require('@shopify/react-native-skia');
    const b64 = await new File(fileUri).base64();
    const img = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(b64));
    if (!img) return null;
    // cover-crop to 3:4
    const iw = img.width(), ih = img.height();
    const targetAspect = THUMB_W / THUMB_H;
    let sw = iw, sh = ih;
    if (iw / ih > targetAspect) sw = ih * targetAspect; else sh = iw / targetAspect;
    const sx = (iw - sw) / 2, sy = (ih - sh) / 2;
    const surface = Skia.Surface.MakeOffscreen(THUMB_W, THUMB_H);
    if (!surface) return null;
    surface.getCanvas().drawImageRect(img, Skia.XYWHRect(sx, sy, sw, sh), Skia.XYWHRect(0, 0, THUMB_W, THUMB_H), Skia.Paint());
    surface.flush();
    const out = surface.makeImageSnapshot().encodeToBase64(ImageFormat.JPEG, 72);
    return out ? `data:image/jpeg;base64,${out}` : null;
  } catch {
    return null;
  }
}

/** Copies the picked/taken photo into app storage, indexes it, returns the saved entry. Throws only if the copy itself fails. */
export async function addProgressPhoto(srcUri: string, pose: PhotoPose = 'front'): Promise<ProgressPhoto> {
  const dir = new Directory(Paths.document, 'progress-photos');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const ts = Date.now();
  const id = `${ts}-${Math.random().toString(36).slice(2, 7)}`;
  const dest = new File(dir, `${id}.jpg`);
  new File(srcUri).copy(dest);
  const photo: ProgressPhoto = { id, ts, pose, uri: dest.uri, thumb: await makeThumb(dest.uri) };
  const all = await listProgressPhotos();
  await AsyncStorage.setItem(PROGRESS_PHOTOS_KEY, JSON.stringify([photo, ...all]));
  return photo;
}

/**
 * Removes one progress photo (the user's own picture, from inside the app): out of the index first (so it is gone from the Progress tab at once, even if removing
 * the file fails), then the picture file from the phone. Returns false only if the photo was not in the index.
 */
export async function removeProgressPhoto(id: string): Promise<boolean> {
  const all = await listProgressPhotos();
  const hit = all.find((p) => p.id === id);
  if (!hit) return false;
  await AsyncStorage.setItem(PROGRESS_PHOTOS_KEY, JSON.stringify(all.filter((p) => p.id !== id)));
  try { const f = new File(hit.uri); if (f.exists) f.delete(); } catch { /* the entry is gone from the list; a leftover file is harmless */ }
  void removePhotoFromCloud(hit.ts).catch(() => {});   // (2026-12-21) the cloud copy goes too, or it would come back the next time he signs in
  return true;
}

// ── the cloud copy (best effort, never blocks and never throws to the screen) ────────────────────────────────────────────
// A photo is uploaded right after it is taken (progress-photo-screen / progress tab), at path "<user>/<upload time>.jpg", so the upload time is within a few
// seconds of the photo's own time (ts). That is how the two are matched: no change to the upload code or the database.
const CLOUD_MATCH_MS = 120000;
const tsOfPath = (path: string): number => { const m = /\/(\d{12,14})\.jpg$/.exec(path); return m ? parseInt(m[1], 10) : 0; };

/** pure: which cloud paths are not on the phone yet (matched by time, within CLOUD_MATCH_MS), oldest first */
export function missingCloudPhotos(cloudPaths: string[], localTs: number[]): { path: string; ts: number }[] {
  return cloudPaths.map((path) => ({ path, ts: tsOfPath(path) })).filter((c) => c.ts > 0 && !localTs.some((t) => Math.abs(t - c.ts) <= CLOUD_MATCH_MS)).sort((a, b) => a.ts - b.ts);
}

export async function removePhotoFromCloud(ts: number): Promise<void> {
  const { supabase } = require('../constants/supabase') as typeof import('../constants/supabase');
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { data } = await supabase.from('progress_photos').select('id, storage_path').eq('user_id', user.id);
  const hits = (data ?? []).filter((r: any) => Math.abs(tsOfPath(r.storage_path) - ts) <= CLOUD_MATCH_MS);
  if (!hits.length) return;
  await supabase.storage.from('progress-photos').remove(hits.map((r: any) => r.storage_path));
  await supabase.from('progress_photos').delete().in('id', hits.map((r: any) => r.id));
}

/** Signing back in on a new phone: downloads the photos the cloud has and the phone does not (as "front" photos; the pose is not stored in the cloud). Returns how many. */
export async function restoreProgressPhotosFromCloud(): Promise<number> {
  const { supabase } = require('../constants/supabase') as typeof import('../constants/supabase');
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;
  const { data } = await supabase.from('progress_photos').select('storage_path').eq('user_id', user.id);
  const have = await listProgressPhotos();
  const todo = missingCloudPhotos((data ?? []).map((r: any) => r.storage_path as string), have.map((p) => p.ts));
  if (!todo.length) return 0;
  const dir = new Directory(Paths.document, 'progress-photos');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const added: ProgressPhoto[] = [];
  for (const c of todo) {
    try {
      const { data: blob, error } = await supabase.storage.from('progress-photos').download(c.path);
      if (error || !blob) continue;
      const id = `${c.ts}-cloud`;
      const dest = new File(dir, `${id}.jpg`);
      dest.write(new Uint8Array(await (blob as any).arrayBuffer()));
      added.push({ id, ts: c.ts, pose: 'front', uri: dest.uri, thumb: await makeThumb(dest.uri) });
    } catch { /* one photo failing never stops the rest */ }
  }
  if (added.length) await AsyncStorage.setItem(PROGRESS_PHOTOS_KEY, JSON.stringify([...added, ...have]));
  return added.length;
}
