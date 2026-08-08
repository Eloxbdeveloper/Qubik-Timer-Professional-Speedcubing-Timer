const CACHE_NAME = "qubik-timer-v2";
const ASSETS = [
    "/",
    "/index.html",
    "/manifest.json",
    "/src/Backups/backupDB.js",
    "/src/Backups/backupProm.js",
    "/src/Backups/backupScrambler.js",
    "/src/Backups/styles.css",
    "/src/application/repositories/migration_repository.js",
    "/src/application/repositories/session_repository.js",
    "/src/application/repositories/settings_repository.js",
    "/src/application/repositories/solve_repository.js",
    "/src/application/services/migration_service.js",
    "/src/application/services/session_service.js",
    "/src/application/services/settings_service.js",
    "/src/application/services/solve_service.js",
    "/src/averages/average_Best.js",
    "/src/averages/average_calculations.js",
    "/src/averages/average_render.js",
    "/src/averages/average_state.js",
    "/src/configuration/create_config_overlay.js",
    "/src/configuration/create_donate_overlay.js",
    "/src/core/container.js",
    "/src/core/main.js",
    "/src/core/migrate.js",
    "/src/database/DB_render.js",
    "/src/database/average_DB.js",
    "/src/database/cards_render.js",
    "/src/database/crud.js",
    "/src/database/init_DB.js",
    "/src/database/stats_render.js",
    "/src/domain/constants.js",
    "/src/domain/entities/session.js",
    "/src/domain/entities/solve.js",
    "/src/domain/errors.js",
    "/src/domain/values/penalty.js",
    "/src/fonts/Inter-400.woff2",
    "/src/fonts/Oxanium-200.woff2",
    "/src/fonts/Oxanium-300.woff2",
    "/src/fonts/Oxanium-400.woff2",
    "/src/fonts/Oxanium-500.woff2",
    "/src/fonts/Oxanium-600.woff2",
    "/src/fonts/Oxanium-700.woff2",
    "/src/images/banner.png",
    "/src/images/breb.jpeg",
    "/src/images/icon.png",
    "/src/images/icon_mobile.png",
    "/src/images/logo.jpeg",
    "/src/images/logo.png",
    "/src/images/paypal.jpeg",
    "/src/images/solves.png",
    "/src/infrastructure/database/db.js",
    "/src/infrastructure/database/dto/session_dto.js",
    "/src/infrastructure/database/dto/solve_dto.js",
    "/src/infrastructure/database/mappers/session_mapper.js",
    "/src/infrastructure/database/mappers/solve_mapper.js",
    "/src/infrastructure/database/repositories/dexie_migration_repository.js",
    "/src/infrastructure/database/repositories/dexie_session_repository.js",
    "/src/infrastructure/database/repositories/dexie_settings_repository.js",
    "/src/infrastructure/database/repositories/dexie_solve_repository.js",
    "/src/infrastructure/database/settings_keys.js",
    "/src/infrastructure/migration/legacy_combo_map.js",
    "/src/infrastructure/migration/legacy_db.js",
    "/src/infrastructure/migration/legacy_settings_mapper.js",
    "/src/infrastructure/migration/legacy_snapshot.js",
    "/src/infrastructure/migration/legacy_solve_mapper.js",
    "/src/scrambler/cube_render.js",
    "/src/scrambler/render.js",
    "/src/scrambler/rotations.js",
    "/src/scrambler/scramble_local.js",
    "/src/scrambler/scrambler_engine.js",
    "/src/scrambler/scrambler_main.js",
    "/src/scrambler/timer.js",
    "/src/sessions/combo.js",
    "/src/sessions/sessions.js",
    "/src/solves/solve_factory.js",
    "/src/solves/solve_state.js",
    "/src/styles/base.css",
    "/src/styles/cube.css",
    "/src/styles/main.css",
    "/src/styles/modals.css",
    "/src/styles/navbar.css",
    "/src/styles/panels.css",
    "/src/styles/responsive-mobile.css",
    "/src/styles/responsive.css",
    "/src/styles/scramble.css",
    "/src/styles/timer.css",
    "/src/utils/time_format.js",
    "/src/vendor/big-puzzle-orientation-ZVZQJEF5-MHKBJ5FA.js",
    "/src/vendor/big-puzzle-orientation-ZVZQJEF5-UEGTTTE2.js",
    "/src/vendor/chunk-2VGVFR3M.js",
    "/src/vendor/chunk-3EJWSGTU.js",
    "/src/vendor/chunk-4GBS2WJF.js",
    "/src/vendor/chunk-5TFWV6XN.js",
    "/src/vendor/chunk-72WKQOAE.js",
    "/src/vendor/chunk-A44VYEQZ.js",
    "/src/vendor/chunk-CE43FJS3.js",
    "/src/vendor/chunk-DUDDEJ5D.js",
    "/src/vendor/chunk-EW2V7OVK.js",
    "/src/vendor/chunk-IQQWQQOL.js",
    "/src/vendor/chunk-P2IIHONG.js",
    "/src/vendor/chunk-PG5J7XIK.js",
    "/src/vendor/chunk-REJGHR4C.js",
    "/src/vendor/chunk-SQE76S5B.js",
    "/src/vendor/chunk-V5XZP4BB.js",
    "/src/vendor/chunk-ZZXIABPY.js",
    "/src/vendor/dexie.js",
    "/src/vendor/inside-Q56GLXG4-QPGK2Y3U.js",
    "/src/vendor/inside-Q56GLXG4-TS5HR3WO.js",
    "/src/vendor/puzzle-geometry-5XR5XHPQ.js",
    "/src/vendor/puzzle-geometry-SOXRKG6Z.js",
    "/src/vendor/puzzles-dynamic-3x3x3-FYXD7SIU-N7WVG43D.js",
    "/src/vendor/puzzles-dynamic-3x3x3-FYXD7SIU-UFCB4LPA.js",
    "/src/vendor/puzzles-dynamic-4x4x4-REUXFQJ4-KLPI32ZM.js",
    "/src/vendor/puzzles-dynamic-4x4x4-REUXFQJ4-R4RRUEUC.js",
    "/src/vendor/puzzles-dynamic-megaminx-2LVHIDL4-LTLX2WAK.js",
    "/src/vendor/puzzles-dynamic-megaminx-2LVHIDL4-MR3ULVUA.js",
    "/src/vendor/puzzles-dynamic-side-events-IMYJ533P-5AKNSFWU.js",
    "/src/vendor/puzzles-dynamic-side-events-IMYJ533P-SBC7VKGC.js",
    "/src/vendor/puzzles-dynamic-unofficial-P3TW433I-IT2OA5W3.js",
    "/src/vendor/puzzles-dynamic-unofficial-P3TW433I-UV4JBSY7.js",
    "/src/vendor/scramble.js",
    "/src/vendor/search-dynamic-sgs-side-events-GB4WAJ7I-H75GJBIG.js",
    "/src/vendor/search-dynamic-sgs-side-events-GB4WAJ7I-U3BFKVHG.js",
    "/src/vendor/search-dynamic-sgs-unofficial-2CECFBP3-5HH7VYK6.js",
    "/src/vendor/search-dynamic-sgs-unofficial-2CECFBP3-6BXUUKLT.js",
    "/src/vendor/search-dynamic-solve-3x3x3-B2L4IN34-QCYJVDOI.js",
    "/src/vendor/search-dynamic-solve-3x3x3-B2L4IN34-TLCG63RG.js",
    "/src/vendor/search-dynamic-solve-4x4x4-E576AITS-K4V65RDG.js",
    "/src/vendor/search-dynamic-solve-4x4x4-E576AITS-QJ5T5CFO.js",
    "/src/vendor/search-dynamic-solve-fto-UZMNOI6U-L4STEH73.js",
    "/src/vendor/search-dynamic-solve-fto-UZMNOI6U-MCO7UWTA.js",
    "/src/vendor/search-dynamic-solve-master_tetraminx-GIS7T5B7-73IK7TRZ.js",
    "/src/vendor/search-dynamic-solve-master_tetraminx-GIS7T5B7-7WXJL7M4.js",
    "/src/vendor/search-worker-entry-5WYDJZUA.js",
    "/src/vendor/search-worker-entry-BCDC455U.js",
    "/src/vendor/twips-YHXBF55O-GHY3BYWJ.js",
    "/src/vendor/twips-YHXBF55O-MGEM2NWF.js",
    "/src/vendor/twips_wasm_bg-RWVQBVBA-5YCKA6O5-PUC2RXRB.js",
    "/src/vendor/twips_wasm_bg-RWVQBVBA-5YCKA6O5-X2GYS3XR.js",
    "/src/vendor/twisty-dynamic-3d-VGZIQ64W-6HLCMV5J.js",
    "/src/vendor/twisty-dynamic-3d-VGZIQ64W-QLCESXDF.js",
    "/src/vendor/twisty.js",
    "/sw.js",
];

self.addEventListener("install", (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS);
        }),
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key)),
            );
        }),
    );
    self.clients.claim();
});

self.addEventListener("message", (event) => {
    if (event.data && event.data.type === "SKIP_WAITING") {
        self.skipWaiting();
    }
});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;

    event.respondWith(
        caches.match(event.request).then((cached) => {
            const networkFetch = fetch(event.request)
                .then((response) => {
                    if (response.ok) {
                        const clone = response.clone();
                        caches.open(CACHE_NAME).then((cache) => {
                            cache.put(event.request, clone);
                        });
                    }
                    return response;
                })
                .catch(() => undefined);

            if (cached) return cached;

            if (event.request.mode === "navigate") {
                return networkFetch.then((response) => {
                    if (response && response.ok) return response;
                    return caches.match("/index.html").then((fallback) => {
                        return (
                            fallback ||
                            new Response("", {
                                status: 408,
                                statusText: "Request Timeout",
                            })
                        );
                    });
                });
            }

            return networkFetch.then((response) => {
                if (response && response.ok) return response;
                return (
                    cached ||
                    new Response("", {
                        status: 408,
                        statusText: "Request Timeout",
                    })
                );
            });
        }),
    );
});
