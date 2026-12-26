const prefix = "resonance:" + self.registration.scope + ":";
const current = prefix + version;
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(current)
      .then((cache) =>
        cache.addAll(
          files.map(
            (file) =>
              new Request(new URL(file, self.registration.scope), {
                cache: "reload",
              }),
          ),
        ),
      ),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(prefix) && k !== current)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    !url.href.startsWith(self.registration.scope)
  )
    return;
  const file =
    url.href.slice(self.registration.scope.length).split("?")[0] ||
    "index.html";
  if (files.includes(file))
    event.respondWith(
      caches
        .open(current)
        .then((cache) => cache.match(file))
        .then((hit) => hit || fetch(event.request)),
    );
});
