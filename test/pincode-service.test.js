import test from "node:test";
import assert from "node:assert/strict";
import { createPincodeService, parseCoordinate } from "../src/pincode-service.js";
import { UpstreamError } from "../src/errors.js";

function record(index, type = "BO") {
  return {
    officename: `Office ${index}`,
    officetype: type,
    delivery: "Delivery",
    district: "DISTRICT",
    statename: "STATE",
    latitude: "12.5",
    longitude: "77.5"
  };
}

test("fetches every upstream page and maps office fields", async () => {
  const requests = [];
  const pages = [
    { total: 23, records: Array.from({ length: 10 }, (_, i) => record(i)) },
    { total: 23, records: Array.from({ length: 10 }, (_, i) => record(i + 10)) },
    { total: 23, records: [record(20), record(21), record(22)] }
  ];
  const getOffices = createPincodeService({
    apiKey: "test-key",
    httpClient: {
      get: async (url, config) => {
        requests.push({ url, config });
        return { data: pages[requests.length - 1] };
      }
    }
  });

  const offices = await getOffices("110001");

  assert.equal(offices.length, 23);
  assert.deepEqual(requests.map(({ config }) => config.params.offset), [0, 10, 20]);
  assert.equal(requests[0].config.params["filters[pincode]"], "110001");
  assert.equal(offices[0].latitude, 12.5);
  assert.equal(offices[0].longitude, 77.5);
});

test("returns no records for an unknown pincode", async () => {
  const getOffices = createPincodeService({
    apiKey: "test-key",
    httpClient: { get: async () => ({ data: { total: 0, records: [] } }) }
  });

  assert.deepEqual(await getOffices("000000"), []);
});

test("rejects incomplete or malformed upstream responses", async () => {
  const getOffices = createPincodeService({
    apiKey: "test-key",
    httpClient: {
      get: async () => ({ data: { total: 11, records: Array(10).fill(record(1)) } })
    }
  });

  await assert.rejects(getOffices("110001"), UpstreamError);
});

test("reports upstream timeouts as gateway timeouts", async () => {
  const getOffices = createPincodeService({
    apiKey: "test-key",
    httpClient: {
      get: async () => {
        const error = new Error("timeout");
        error.code = "ECONNABORTED";
        throw error;
      }
    }
  });

  await assert.rejects(getOffices("110001"), (error) => error.statusCode === 504);
});

test("normalizes unusable coordinates to null", () => {
  assert.equal(parseCoordinate(undefined, -90, 90), null);
  assert.equal(parseCoordinate("not-a-number", -90, 90), null);
  assert.equal(parseCoordinate("150", -90, 90), null);
  assert.equal(parseCoordinate("250", -180, 180), null);
  assert.equal(parseCoordinate("90", -90, 90), 90);
  assert.equal(parseCoordinate("-180", -180, 180), -180);
  assert.equal(parseCoordinate("12.34", -90, 90), 12.34);
});
