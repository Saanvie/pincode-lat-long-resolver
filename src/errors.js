export class UpstreamError extends Error {
  constructor(message, { statusCode = 502, cause } = {}) {
    super(message, { cause });
    this.name = "UpstreamError";
    this.statusCode = statusCode;
  }
}
