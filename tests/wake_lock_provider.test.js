import { test } from "node:test";
import assert from "node:assert/strict";

import { BrowserWakeLockProvider } from "../src/infrastructure/browser/wake_lock_provider.js";

function createFakeSentinel() {
  let releaseHandler = null;
  let released = false;

  return {
    get released() {
      return released;
    },

    addEventListener(type, handler) {
      if (type === "release") {
        releaseHandler = handler;
      }
    },

    async release() {
      released = true;
      releaseHandler?.();
    },

    simulateBrowserRelease() {
      released = true;
      releaseHandler?.();
    },
  };
}

function createFakeNavigator({ reject = false } = {}) {
  const sentinel = createFakeSentinel();
  let requestCount = 0;

  return {
    sentinel,

    get requestCount() {
      return requestCount;
    },

    wakeLock: {
      async request(type) {
        requestCount += 1;
        if (type !== "screen") {
          throw new Error(`Tipo de wake lock no soportado: ${type}`);
        }
        if (reject) {
          throw new Error("NotAllowedError");
        }
        return sentinel;
      },
    },
  };
}

test("solicita y activa el wake lock cuando la plataforma lo soporta", async () => {
  const navigator = createFakeNavigator();
  const provider = new BrowserWakeLockProvider(navigator);

  assert.equal(provider.isSupported, true);
  assert.equal(provider.isActive, false);

  const result = await provider.request();

  assert.equal(result, true);
  assert.equal(provider.isActive, true);
  assert.equal(navigator.requestCount, 1);
});

test("detecta cuando la plataforma no soporta wake lock", async () => {
  const provider = new BrowserWakeLockProvider({});

  assert.equal(provider.isSupported, false);

  const result = await provider.request();

  assert.equal(result, false);
  assert.equal(provider.isActive, false);
});

test("es idempotente: no solicita dos veces si ya esta activo", async () => {
  const navigator = createFakeNavigator();
  const provider = new BrowserWakeLockProvider(navigator);

  await provider.request();
  const secondResult = await provider.request();

  assert.equal(secondResult, true);
  assert.equal(provider.isActive, true);
  assert.equal(navigator.requestCount, 1);
});

test("las llamadas concurrentes comparten una unica solicitud", async () => {
  const navigator = createFakeNavigator();
  const provider = new BrowserWakeLockProvider(navigator);

  const [first, second] = await Promise.all([provider.request(), provider.request()]);

  assert.equal(first, true);
  assert.equal(second, true);
  assert.equal(provider.isActive, true);
  assert.equal(navigator.requestCount, 1);
});

test("limpia el estado cuando el navegador libera el lock espontaneamente", async () => {
  const navigator = createFakeNavigator();
  const provider = new BrowserWakeLockProvider(navigator);

  await provider.request();
  assert.equal(provider.isActive, true);

  navigator.sentinel.simulateBrowserRelease();

  assert.equal(provider.isActive, false);
});

test("libera el lock activo y limpia el estado", async () => {
  const navigator = createFakeNavigator();
  const provider = new BrowserWakeLockProvider(navigator);

  await provider.request();
  await provider.release();

  assert.equal(provider.isActive, false);
  assert.equal(navigator.sentinel.released, true);
});

test("liberar sin lock activo no falla", async () => {
  const navigator = createFakeNavigator();
  const provider = new BrowserWakeLockProvider(navigator);

  await assert.doesNotReject(async () => {
    await provider.release();
  });

  assert.equal(provider.isActive, false);
  assert.equal(navigator.requestCount, 0);
});

test("captura el error si la plataforma rechaza la solicitud", async () => {
  const navigator = createFakeNavigator({ reject: true });
  const provider = new BrowserWakeLockProvider(navigator);

  const result = await provider.request();

  assert.equal(result, false);
  assert.equal(provider.isActive, false);
});
