import { readdirSync, writeFileSync } from "node:fs";
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "sw.js")
  .map((f) => f.parentPath.replaceAll("\\", "/").slice(4) + "/" + f.name);
writeFileSync(
  "dist/sw.js",
  `const id='fretline-${Date.now()}'
self.oninstall=e=>e.waitUntil(caches.open(id).then(c=>c.addAll(${JSON.stringify(["/", ...files])})))
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('fretline-')&&k!==id).map(k=>caches.delete(k)))))
self.onfetch=e=>{if(e.request.method==='GET')e.respondWith(caches.open(id).then(c=>c.match(e.request,{ignoreVary:true})).then(r=>r||fetch(e.request)))}`,
);

