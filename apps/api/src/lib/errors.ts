export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

// `code` is optional so callers can give clients a specific reason (EMAIL_TAKEN, INVALID_CREDENTIALS).
export const notFound = (message: string, code = "NOT_FOUND") => new HttpError(404, code, message);
export const badRequest = (message: string, code = "BAD_REQUEST") =>
  new HttpError(400, code, message);
export const unauthorized = (message: string, code = "UNAUTHORIZED") =>
  new HttpError(401, code, message);
export const forbidden = (message: string, code = "FORBIDDEN") => new HttpError(403, code, message);
export const conflict = (message: string, code = "CONFLICT") => new HttpError(409, code, message);
export const tooManyRequests = (message: string, code = "TOO_MANY_REQUESTS") =>
  new HttpError(429, code, message);
