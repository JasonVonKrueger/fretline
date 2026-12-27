import { createStore, promisifyRequest } from "idb-keyval";
// Each song has its own record, so tabs never overwrite each other's songs.
// This is idb-keyval's default database, where the old "songs" array lives.
const db = createStore("keyval-store", "keyval");
const prefix = "song:";
const all = IDBKeyRange.bound(prefix, prefix + "\uffff");
const channel = new BroadcastChannel("fretline");
type Change = "changed" | "replaced";
const announce = (change: Change) => channel.postMessage(change);
export const onRemoteChange = (fn: (change: Change) => void) => {
  channel.onmessage = (e) => fn(e.data);
};

// Read and write one song in a single transaction. Returning undefined from
// `fn` leaves storage untouched.
const modify = (id: string, fn: (old: any) => any) =>
  db("readwrite", (s) => {
    const request = s.get(prefix + id);
    request.onsuccess = () => {
      const next = fn(request.result);
      if (next) s.put(next, prefix + id);
    };
    return promisifyRequest(s.transaction);
  });

export const read = (id: string): Promise<any> =>
  db("readonly", (s) => promisifyRequest(s.get(prefix + id)));
export const readAll = (): Promise<any[]> =>
  db("readonly", (s) => promisifyRequest(s.getAll(all)));

// Split the old single-array library into records, all or nothing.
export const migrate = () =>
  db("readwrite", (s) => {
    const old = s.get("songs");
    old.onsuccess = () => {
      if (!old.result) return;
      for (const song of old.result) {
        const existing = s.getKey(prefix + song.id);
        existing.onsuccess = () => {
          if (existing.result === undefined) s.put(song, prefix + song.id);
        };
      }
      s.delete("songs");
    };
    return promisifyRequest(s.transaction);
  });

// Keeps the stored copy if another tab already added this song.
export async function add(song: any) {
  await modify(song.id, (old) => (old ? undefined : song));
  announce("changed");
}
// Practice saves are frequent and stay quiet; other tabs reread on open.
// A song removed in another tab is not brought back.
export const patch = (id: string, fields: object) =>
  modify(id, (old) => old && { ...old, ...fields });
export async function edit(id: string, fields: object) {
  await patch(id, fields);
  announce("changed");
}
export async function remove(id: string) {
  await db("readwrite", (s) => {
    s.delete(prefix + id);
    return promisifyRequest(s.transaction);
  });
  announce("changed");
}
export async function replaceAll(songs: any[]) {
  await db("readwrite", (s) => {
    s.delete(all);
    for (const song of songs) s.put(song, prefix + song.id);
    return promisifyRequest(s.transaction);
  });
  announce("replaced");
}

// The custom sound font sits outside the song keys, so restores keep it.
export const readFont = (): Promise<any> =>
  db("readonly", (s) => promisifyRequest(s.get("soundfont")));
export const setFont = (font: object | null) =>
  db("readwrite", (s) => {
    if (font) s.put(font, "soundfont");
    else s.delete("soundfont");
    return promisifyRequest(s.transaction);
  });
