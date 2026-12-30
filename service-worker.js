"use strict";

/* ==========================================
   SAKINAH | OFFLINE SERVICE WORKER
========================================== */

const CACHE_NAME = "sakinah-v2";

const APP_FILES = [
    "./",
    "./index.html",
    "./style.css",
    "./script.js",
    "./auth.js",
    "./supabase.js",
    "./manifest.json",
    "./assets/icon-192.png",
    "./assets/icon-512.png"
];


/* ==========================================
   INSTALL
========================================== */

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(async (cache) => {
                for (const file of APP_FILES) {
                    try {
                        await cache.add(file);
                    } catch (error) {
                        console.warn(
                            "Sakinah: Could not cache file:",
                            file,
                            error
                        );
                    }
                }
            })
            .then(() => self.skipWaiting())
    );
});


/* ==========================================
   ACTIVATE
========================================== */

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((key) =>
                            key.startsWith("sakinah-") &&
                            key !== CACHE_NAME
                        )
                        .map((key) => caches.delete(key))
                )
            )
            .then(() => self.clients.claim())
    );
});


/* ==========================================
   FETCH
========================================== */

self.addEventListener("fetch", (event) => {
    const request = event.request;

    if (request.method !== "GET") return;

    const url = new URL(request.url);

    if (url.origin !== self.location.origin) return;

    event.respondWith(
        caches.match(request)
            .then((cachedResponse) => {
                if (cachedResponse) {
                    return cachedResponse;
                }

                return fetch(request)
                    .then((response) => {
                        if (
                            response &&
                            response.status === 200 &&
                            response.type === "basic"
                        ) {
                            const copy = response.clone();

                            caches.open(CACHE_NAME)
                                .then((cache) => {
                                    cache.put(request, copy);
                                });
                        }

                        return response;
                    });
            })
            .catch(() => {
                if (request.mode === "navigate") {
                    return caches.match("./index.html");
                }

                return new Response("", {
                    status: 503,
                    statusText: "Offline"
                });
            })
    );
});
