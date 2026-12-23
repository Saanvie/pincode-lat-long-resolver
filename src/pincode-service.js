import axios from "axios";
import { UpstreamError } from "./errors.js";

const DEFAULT_PAGE_SIZE = 10;

function parseCoordinate(value, min, max) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }

  const coordinate = Number(value);
  return Number.isFinite(coordinate) && coordinate >= min && coordinate <= max
    ? coordinate
    : null;
}

function normalizeOffice(record) {
  if (!record || typeof record !== "object") {
    throw new UpstreamError("Government API returned an invalid office record");
  }
  if (!["HO", "PO", "BO"].includes(record.officetype)) {
    throw new UpstreamError("Government API returned an invalid office type");
  }

  return {
    name: record.officename,
    type: record.officetype,
    delivery: record.delivery,
    district: record.district,
    state: record.statename,
    latitude: parseCoordinate(record.latitude, -90, 90),
    longitude: parseCoordinate(record.longitude, -180, 180)
  };
}

function validatePage(data) {
  const total = Number(data?.total);
  if (
    !data ||
    typeof data !== "object" ||
    data.total === null ||
    data.total === undefined ||
    String(data.total).trim() === "" ||
    !Number.isInteger(total) ||
    total < 0 ||
    !Array.isArray(data.records)
  ) {
    throw new UpstreamError("Government API returned an unexpected response");
  }

  return { total, records: data.records };
}

function makeUpstreamError(error) {
  if (error instanceof UpstreamError) {
    return error;
  }

  const timedOut =
    error.code === "ECONNABORTED" ||
    error.code === "ETIMEDOUT" ||
    error.message?.toLowerCase().includes("timeout");

  return new UpstreamError(
    timedOut
      ? "Government API request timed out"
      : "Government API request failed",
    { statusCode: timedOut ? 504 : 502, cause: error }
  );
}

export function createPincodeService({
  httpClient = axios,
  apiKey = process.env.DATA_GOV_IN_API_KEY,
  apiUrl =
    process.env.DATA_GOV_IN_API_URL ??
    "https://api.data.gov.in/resource/5c2f62fe-5afa-4119-a499-fec9d604d5bd",
  timeoutMs = Number(process.env.UPSTREAM_TIMEOUT_MS) || 5000,
  pageSize = DEFAULT_PAGE_SIZE
} = {}) {
  return async function getOffices(pincode) {
    if (!apiKey) {
      throw new UpstreamError("Government API key is not configured", {
        statusCode: 500
      });
    }

    const offices = [];
    let total;
    let offset = 0;

    try {
      do {
        const response = await httpClient.get(apiUrl, {
          timeout: timeoutMs,
          params: {
            "api-key": apiKey,
            format: "json",
            limit: pageSize,
            offset,
            "filters[pincode]": pincode
          }
        });
        const page = validatePage(response.data);

        if (total === undefined) {
          total = page.total;
        } else if (page.total !== total) {
          throw new UpstreamError("Government API returned inconsistent totals");
        }

        if (offices.length + page.records.length > total) {
          throw new UpstreamError("Government API returned more records than expected");
        }
        if (page.records.length === 0 && offices.length < total) {
          throw new UpstreamError("Government API returned an incomplete page");
        }

        offices.push(...page.records.map(normalizeOffice));
        offset += page.records.length;
      } while (offices.length < total);
    } catch (error) {
      throw makeUpstreamError(error);
    }

    return offices;
  };
}

export { normalizeOffice, parseCoordinate };
