# Pincode to Lat/Long Resolver

An Express API that looks up India Post offices by pincode using the All India Pincode Directory on data.gov.in. It fetches every upstream page (the API key may limit each response to 10 records), then identifies the highest office level present: HO, PO, or BO.

## Requirements

- Node.js 18 or later
- A data.gov.in API key

## Setup and run

```sh
npm install
```

Copy `.env.example` to `.env` and set `DATA_GOV_IN_API_KEY` to your data.gov.in key. Then run:

```sh
npm start
```

The server listens on port `3000` by default. Configure `PORT`, `DATA_GOV_IN_API_URL`, and `UPSTREAM_TIMEOUT_MS` in `.env` as needed. For development with automatic restarts, use `npm run dev`.

## Pagination

Pagination is handled internally when this API fetches data from data.gov.in. The upstream API returns at most 10 records per request for the configured key, so the service starts with `offset=0` and requests subsequent pages (`offset=10`, `offset=20`, and so on) until it has collected the upstream `total`.

For example, a pincode with 23 offices is fetched in pages of 10, 10, and 3 records. The local `/offices` endpoint then returns all 23 offices in one response; it does not expose `page`, `limit`, or `offset` query parameters. The `/location` endpoint uses the complete set of fetched offices before choosing the highest available level.

## Endpoints

### `GET /pincodes/{pincode}/offices`

Returns every post office associated with a six-digit pincode.

For pincode `560001`, this endpoint returns all **9** offices, including the HO, POs, and any BOs. The example below is abbreviated to show one office; the actual `offices` array contains all 9 records and `count` is `9`.

```json
{
  "pincode": "560001",
  "count": 9,
  "offices": [
    {
      "name": "Bengaluru G.P.O.",
      "type": "HO",
      "delivery": "Delivery",
      "district": "BENGALURU URBAN",
      "state": "KARNATAKA",
      "latitude": 12.971599,
      "longitude": 77.594563
    }
  ]
}
```

Coordinates that are missing or invalid in upstream records are returned as `null` from this endpoint.

### `GET /pincodes/{pincode}/location`

Returns all offices at the highest level found for the pincode (HO before PO before BO). For example, `110001` returns both of its HO records. This endpoint responds with `502` if any selected top-level office has missing or invalid coordinates rather than returning an incomplete location.

For `560001`, there is one HO (`Bengaluru G.P.O.`), so this endpoint returns that one office. In short: `/offices` returns all 9 offices for this pincode; `/location` returns only its highest-level office.

```json
{
  "pincode": "110001",
  "level": "HO",
  "count": 2,
  "offices": [
    {
      "name": "New Delhi GPO",
      "type": "HO",
      "delivery": "Delivery",
      "district": "NEW DELHI",
      "state": "DELHI",
      "latitude": 28.626806,
      "longitude": 77.20663
    },
    {
      "name": "Sansad Marg HO",
      "type": "HO",
      "delivery": "Non Delivery",
      "district": "NEW DELHI",
      "state": "DELHI",
      "latitude": 28.6225833,
      "longitude": 77.2127222
    }
  ]
}
```

## Errors

- `400 invalid_pincode`: pincode is not exactly six digits.
- `404 pincode_not_found`: the upstream API reports no offices for the pincode.
- `502 upstream_error`: upstream request/response failure or unusable coordinates for the selected location offices.
- `504 upstream_error`: upstream API request timed out.

Error responses have the form `{"error":"...","message":"..."}`.

## Tests

Run `npm test`. The automated tests cover pagination beyond 10 records, unknown pincodes, malformed/incomplete upstream responses, timeout handling, invalid pincode formats, HO/PO/BO selection, multiple HOs, and invalid location coordinates.

For a live check after configuring `.env`, try:

```sh
curl http://localhost:3000/pincodes/560001/offices
curl http://localhost:3000/pincodes/110001/location
```
