import { test } from "node:test";
import assert from "node:assert/strict";

import { WakeLockService } from "../src/application/services/wake_lock_service.js";

function createFakeProvider({ requestResult = true, throws = false } = {}) {
  let active = false;
  let requestCount = 0;
  let releaseCount = 0;

  return {
    get isSupported() {
      return true;
    },

    get isActive() {
      return active;
    },

    get requestCount() {
      return requestCount;
    },

    get releaseCount() {
      return releaseCount;
    },

    async request() {
      requestCount += 1;
      if (throws) {
        throw new Error("Fallo del provider");
      }
      if (requestResult) {
        active = true;
      }
      return requestResult;
    },

    async release() {
      releaseCount += 1;
      active = false;
    },
  };
}

test("solicita el lock cuando el provider esta inactivo", async () => {
  const provider = createFakeProvider();
  const service = new WakeLockService(provider);

  const result = await service.ensureActive();

  assert.equal(result, true);
  assert.equal(provider.isActive, true);
  assert.equal(provider.requestCount, 1);
});

test("no vuelve a solicitar si el provider ya esta activo", async () => {
  const provider = createFakeProvider();
  const service = new WakeLockService(provider);

  await service.ensureActive();
  const secondResult = await service.ensureActive();

  assert.equal(secondResult, true);
  assert.equal(provider.requestCount, 1);
});

test("las llamadas concurrentes comparten la misma promesa", async () => {
  const provider = createFakeProvider();
  const service = new WakeLockService(provider);

  const [first, second] = await Promise.all([
    service.ensureActive(),
    service.ensureActive(),
  ]);

  assert.equal(first, true);
  assert.equal(second, true);
  assert.equal(provider.requestCount, 1);
});

test("no propaga excepciones si el provider falla", async () => {
  const provider = createFakeProvider({ throws: true });
  const service = new WakeLockService(provider);

  const result = await service.ensureActive();

  assert.equal(result, false);
});

test("delega la liberacion en el provider", async () => {
  const provider = createFakeProvider();
  const service = new WakeLockService(provider);

  await service.ensureActive();
  await service.release();

  assert.equal(provider.isActive, false);
  assert.equal(provider.releaseCount, 1);
});

test("liberar sin lock activo no falla", async () => {
  const provider = createFakeProvider();
  const service = new WakeLockService(provider);

  await assert.doesNotReject(async () => {
    await service.release();
  });

  assert.equal(provider.releaseCount, 1);
});
