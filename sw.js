const CACHE_NAME = "qubik-timer-v4";
const ASSETS = [
	"/",
	"/index.html",
	"/manifest.json",
	"/src/application/repositories/import_repository.js",
	"/src/application/repositories/migration_repository.js",
	"/src/application/repositories/session_repository.js",
	"/src/application/repositories/settings_repository.js",
	"/src/application/repositories/solve_repository.js",
	"/src/application/services/export_service.js",
	"/src/application/services/import_service.js",
	"/src/application/services/migration_service.js",
	"/src/application/services/session_service.js",
	"/src/application/services/settings_service.js",
	"/src/application/services/solve_service.js",
	"/src/application/services/wake_lock_service.js",
	"/src/averages/average_render.js",
	"/src/averages/average_state.js",
	"/src/averages/session_stats_cache.js",
	"/src/configuration/appearance_editor.js",
	"/src/configuration/timer_editor.js",
	"/src/configuration/style_editor.js",
	"/src/configuration/stickers_editor.js",
	"/src/configuration/stackmat_panel.js",
	"/src/configuration/theme_file_editor.js",
	"/src/configuration/themes_gallery.js",
	"/src/configuration/background_editor.js",
	"/src/configuration/create_config_overlay.js",
	"/src/configuration/create_data_overlay.js",
	"/src/configuration/create_donate_overlay.js",
	"/src/core/container.js",
	"/src/core/main.js",
	"/src/database/DB_render.js",
	"/src/database/cards_render.js",
	"/src/database/confirm_modal.js",
	"/src/database/stats_render.js",
	"/src/domain/constants.js",
	"/src/domain/entities/session.js",
	"/src/domain/entities/solve.js",
	"/src/domain/errors.js",
	"/src/domain/export/export_builder.js",
	"/src/domain/export/import_deduplicator.js",
	"/src/domain/export/import_validator.js",
	"/src/domain/stackmat/stackmat_machine.js",
	"/src/domain/stackmat/uart_decoder.js",
	"/src/domain/stackmat/packet.js",
	"/src/domain/stats/wca_stats.js",
	"/src/domain/validators.js",
	"/src/domain/values/penalty.js",
	"/src/fonts/Oxanium-200.woff2",
	"/src/fonts/Oxanium-300.woff2",
	"/src/fonts/Oxanium-400.woff2",
	"/src/fonts/Oxanium-500.woff2",
	"/src/fonts/Oxanium-600.woff2",
	"/src/fonts/Oxanium-700.woff2",
	"/src/images/brand-navbar-dark.svg",
	"/src/images/brand-navbar-light.svg",
	"/src/images/brand-banner-dark.svg",
	"/src/images/brand-banner-light.svg",
	"/src/images/brand-icon.svg",
	"/src/images/icon.png",
	"/src/images/icon_mobile_192x192.png",
	"/src/images/icon_mobile_512x512.png",
	"/src/images/icon_mobile_96x96.png",
	"/src/images/logo.jpeg",
	"/src/images/logo.png",
	"/src/images/paypal.jpeg",
	"/src/images/solves.png",
	"/src/infrastructure/browser/stackmat_audio.js",
	"/src/infrastructure/browser/stackmat_worklet.js",
	"/src/infrastructure/browser/wake_lock_provider.js",
	"/src/infrastructure/database/db.js",
	"/src/infrastructure/database/dto/session_dto.js",
	"/src/infrastructure/database/dto/solve_dto.js",
	"/src/infrastructure/database/mappers/session_mapper.js",
	"/src/infrastructure/database/mappers/solve_mapper.js",
	"/src/infrastructure/database/repositories/dexie_import_repository.js",
	"/src/infrastructure/database/repositories/dexie_migration_repository.js",
	"/src/infrastructure/database/repositories/dexie_session_repository.js",
	"/src/infrastructure/database/repositories/dexie_settings_repository.js",
	"/src/infrastructure/database/repositories/dexie_solve_repository.js",
	"/src/infrastructure/database/settings_keys.js",
	"/src/infrastructure/files/file_reader.js",
	"/src/infrastructure/files/file_writer.js",
	"/src/infrastructure/migration/legacy_combo_map.js",
	"/src/infrastructure/migration/legacy_db.js",
	"/src/infrastructure/migration/legacy_settings_mapper.js",
	"/src/infrastructure/migration/legacy_snapshot.js",
	"/src/infrastructure/migration/legacy_solve_mapper.js",
	"/src/scrambler/cube_fullscreen.js",
	"/src/scrambler/render.js",
	"/src/scrambler/scramble_flow.js",
	"/src/scrambler/scramble_local.js",
	"/src/scrambler/scramble_validation.js",
	"/src/scrambler/scrambler_engine.js",
	"/src/scrambler/scrambler_main.js",
	"/src/scrambler/stackmat_controller.js",
	"/src/scrambler/stackmat_status.js",
	"/src/scrambler/timer.js",
	"/src/scrambler/ui_state.js",
	"/src/sessions/active.js",
	"/src/sessions/combo.js",
	"/src/sessions/sessions.js",
	"/src/styles/base.css",
	"/src/styles/buttons.css",
	"/src/styles/cube.css",
	"/src/styles/main.css",
	"/src/styles/modals.css",
	"/src/styles/navbar.css",
	"/src/styles/panels.css",
	"/src/styles/responsive-mobile.css",
	"/src/styles/responsive.css",
	"/src/styles/scramble.css",
	"/src/styles/timer.css",
	"/src/styles/themes.css",
	"/src/styles/tokens.css",
	"/src/utils/session_sort.js",
	"/src/theme-boot.js",
	"/src/domain/color.js",
	"/src/domain/theme.js",
	"/src/domain/panel_styles.js",
	"/src/domain/theme_presets.js",
	"/src/utils/theme.js",
	"/src/utils/timer_decimals.js",
	"/src/utils/background_image.js",
	"/src/domain/stickers.js",
	"/src/domain/theme_file.js",
	"/src/utils/segmented.js",
	"/src/utils/solve_format.js",
	"/src/utils/splash.js",
	"/src/utils/time_format.js",
	"/src/utils/uuid.js",
	"/src/vendor/big-puzzle-orientation-ZVZQJEF5-F44ALNLQ.js",
	"/src/vendor/chunk-6XW7U47G.js",
	"/src/vendor/chunk-C2MAHFD4.js",
	"/src/vendor/chunk-CWB5GY33.js",
	"/src/vendor/chunk-DHXFAECS.js",
	"/src/vendor/chunk-IOZNWPAM.js",
	"/src/vendor/chunk-JVPWXDCR.js",
	"/src/vendor/chunk-OWK656BK.js",
	"/src/vendor/chunk-PCZU6KRA.js",
	"/src/vendor/chunk-RA5WVZ6D.js",
	"/src/vendor/chunk-SQE76S5B.js",
	"/src/vendor/chunk-WGQCBLSO.js",
	"/src/vendor/dexie.js",
	"/src/vendor/inside-Q56GLXG4-I6HPPQKV.js",
	"/src/vendor/puzzle-geometry-MVMHJTEV.js",
	"/src/vendor/puzzles-dynamic-3x3x3-FYXD7SIU-26BHWM45.js",
	"/src/vendor/puzzles-dynamic-4x4x4-REUXFQJ4-HP7EC3XW.js",
	"/src/vendor/puzzles-dynamic-megaminx-2LVHIDL4-OE3YX2G6.js",
	"/src/vendor/puzzles-dynamic-side-events-IMYJ533P-RNEXNB3Y.js",
	"/src/vendor/puzzles-dynamic-unofficial-P3TW433I-V5TYW2IN.js",
	"/src/vendor/scramble.js",
	"/src/vendor/search-dynamic-sgs-side-events-GB4WAJ7I-YLP34RLN.js",
	"/src/vendor/search-dynamic-sgs-unofficial-2CECFBP3-YOR3FVXY.js",
	"/src/vendor/search-dynamic-solve-3x3x3-B2L4IN34-KCWVNLEA.js",
	"/src/vendor/search-dynamic-solve-4x4x4-E576AITS-2E64DHH3.js",
	"/src/vendor/search-dynamic-solve-fto-UZMNOI6U-KEO3O2O6.js",
	"/src/vendor/search-dynamic-solve-master_tetraminx-GIS7T5B7-QMXWEEPO.js",
	"/src/vendor/search-worker-entry-V7WRVJAW.js",
	"/src/vendor/twips-YHXBF55O-K7H574XV.js",
	"/src/vendor/twips_wasm_bg-RWVQBVBA-5YCKA6O5-4ROC4CDB.js",
	"/src/vendor/twisty-dynamic-3d-VGZIQ64W-77ZAYVN3.js",
	"/src/vendor/twisty.js",
	"/sw.js",
];

const IMMUTABLE_EXCEPTIONS = new Set([
  "/src/vendor/twisty.js",
  "/src/vendor/scramble.js",
  "/src/vendor/dexie.js",
]);

const NETWORK_TIMEOUT_MS = 6000;

function isImmutableAsset(url) {
  return (
    url.pathname.startsWith("/src/vendor/") &&
    url.pathname.endsWith(".js") &&
    !IMMUTABLE_EXCEPTIONS.has(url.pathname)
  );
}

function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, {
    signal: controller.signal,
    cache: "no-cache",
  }).finally(() => clearTimeout(timer));
}

function offlineResponse() {
  return new Response("Sin conexión", {
    status: 503,
    statusText: "Service Unavailable",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

function cacheAndRespond(event, request, response) {
  const clone = response.clone();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)),
  );
  return response;
}

function networkFirst(event, request, fallbackUrl) {
  return (async () => {
    try {
      const response = await fetchWithTimeout(request, NETWORK_TIMEOUT_MS);
      if (response && response.ok) {
        return cacheAndRespond(event, request, response);
      }
    } catch (error) {}

    const cached = await caches.match(request);
    if (cached) return cached;

    if (fallbackUrl) {
      const fallback = await caches.match(fallbackUrl);
      if (fallback) return fallback;
    }

    return offlineResponse();
  })();
}

function cacheFirst(event, request) {
  return (async () => {
    const cached = await caches.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response && response.ok) {
        return cacheAndRespond(event, request, response);
      }
    } catch (error) {
      return offlineResponse();
    }

    return new Response("Not Found", {
      status: 404,
      statusText: "Not Found",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  })();
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        ASSETS.map((asset) =>
          cache.add(asset).catch((error) => {
            console.warn(`[sw] no se pudo precachear ${asset}:`, error);
          }),
        ),
      ),
    ),
  );
  self.skipWaiting();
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
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.search) {
    event.respondWith(fetch(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(event, request, "/index.html"));
    return;
  }

  if (isImmutableAsset(url)) {
    event.respondWith(cacheFirst(event, request));
    return;
  }

  event.respondWith(networkFirst(event, request, null));
});
