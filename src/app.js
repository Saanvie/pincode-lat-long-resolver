import express from "express";
import { createPincodeService } from "./pincode-service.js";
import { UpstreamError } from "./errors.js";

const OFFICE_LEVELS = ["HO", "PO", "BO"];

export function createApp({ getOffices = createPincodeService() } = {}) {
  const app = express();

  app.get("/pincodes/:pincode/:resource", async (req, res, next) => {
    const { pincode, resource } = req.params;

    if (!["offices", "location"].includes(resource)) {
      return res.status(404).json({
        error: "not_found",
        message: "Resource not found"
      });
    }

    if (!/^\d{6}$/.test(pincode)) {
      return res.status(400).json({
        error: "invalid_pincode",
        message: "Pincode must be exactly six digits"
      });
    }

    try {
      const offices = await getOffices(pincode);

      if (offices.length === 0) {
        return res.status(404).json({
          error: "pincode_not_found",
          message: `No post offices found for pincode ${pincode}`
        });
      }

      if (resource === "offices") {
        return res.json({ pincode, count: offices.length, offices });
      }

      const level = OFFICE_LEVELS.find((type) =>
        offices.some((office) => office.type === type)
      );
      const topOffices = offices.filter((office) => office.type === level);

      if (
        topOffices.some(
          (office) => office.latitude === null || office.longitude === null
        )
      ) {
        throw new UpstreamError(
          "Top-level office data is missing valid coordinates"
        );
      }

      return res.json({
        pincode,
        level,
        count: topOffices.length,
        offices: topOffices
      });
    } catch (error) {
      return next(error);
    }
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }

    if (error instanceof UpstreamError) {
      return res.status(error.statusCode).json({
        error: "upstream_error",
        message: error.message
      });
    }

    return res.status(500).json({
      error: "internal_error",
      message: "An unexpected error occurred"
    });
  });

  return app;
}
