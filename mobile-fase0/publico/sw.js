// Só para o aparelho aceitar instalar. NÃO guarda nada em cache: tudo vai à rede.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
