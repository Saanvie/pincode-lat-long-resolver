import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createApp } from "../src/app.js";

const office = (name, type, latitude = 12, longitude = 77) => ({
  name,
  type,
  delivery: "Delivery",
  district: "DISTRICT",
  state: "STATE",
  latitude,
  longitude
});

async function withServer(app, run) {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
}

test("rejects invalid pincode formats without calling upstream", async () => {
  let called = false;
  const app = createApp({
    getOffices: async () => {
      called = true;
      return [];
    }
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/pincodes/123/offices`);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "invalid_pincode");
    assert.equal(called, false);
  });
});

test("returns JSON 404 for unsupported resources", async () => {
  const app = createApp({ getOffices: async () => [] });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/pincodes/560001/invalid`);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error, "not_found");
  });
});

test("returns all top-level offices for location and handles PO- and BO-only pins", async () => {
  const newDelhiHOs = [
    office("New Delhi GPO", "HO", 28.626806, 77.20663),
    office("Sansad Marg HO", "HO", 28.6225833, 77.2127222)
  ];
  const byPincode = {
    "110001": [...newDelhiHOs, office("Branch", "BO")],
    "222222": [office("Sub Office", "PO")],
    "333333": [office("Branch Office", "BO")]
  };
  const app = createApp({ getOffices: async (pincode) => byPincode[pincode] ?? [] });

  await withServer(app, async (baseUrl) => {
    const expected = [
      ["110001", "HO", 2],
      ["222222", "PO", 1],
      ["333333", "BO", 1]
    ];

    for (const [pincode, level, count] of expected) {
      const response = await fetch(`${baseUrl}/pincodes/${pincode}/location`);
      const data = await response.json();
      assert.equal(response.status, 200);
      assert.equal(data.level, level);
      assert.equal(data.count, count);
      if (pincode === "110001") {
        assert.deepEqual(
          data.offices.map(({ name, latitude, longitude }) => ({
            name,
            latitude,
            longitude
          })),
          newDelhiHOs.map(({ name, latitude, longitude }) => ({
            name,
            latitude,
            longitude
          }))
        );
      }
    }
  });
});

test("returns all offices for 560001 and a not-found response for absent pincodes", async () => {
  const offices = [
    office("Bengaluru G.P.O.", "HO", 12.971599, 77.594563),
    ...Array.from({ length: 8 }, (_, index) => office(`Branch ${index}`, "BO"))
  ];
  const app = createApp({
    getOffices: async (pincode) => (pincode === "560001" ? offices : [])
  });

  await withServer(app, async (baseUrl) => {
    const listResponse = await fetch(`${baseUrl}/pincodes/560001/offices`);
    const list = await listResponse.json();
    assert.equal(list.count, 9);
    assert.equal(list.offices[0].name, "Bengaluru G.P.O.");
    assert.equal(list.offices[0].latitude, 12.971599);
    assert.equal(list.offices[0].longitude, 77.594563);

    const missingResponse = await fetch(`${baseUrl}/pincodes/999999/offices`);
    assert.equal(missingResponse.status, 404);
    assert.equal((await missingResponse.json()).error, "pincode_not_found");
  });
});

test("location fails explicitly when a top office has invalid coordinates", async () => {
  const app = createApp({
    getOffices: async () => [office("Head Office", "HO", null, 77)]
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/pincodes/110001/location`);
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, "upstream_error");
  });
});
