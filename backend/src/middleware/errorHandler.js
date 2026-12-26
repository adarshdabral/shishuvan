import { HttpError } from '../utils/httpError.js';

export function notFound(_req, _res, next) {
  next(new HttpError(404, 'Route not found'));
}

export function errorHandler(err, _req, res, _next) {
  const isZod = err?.name === 'ZodError';
  const isMongooseValidation = err?.name === 'ValidationError';
  const isCast = err?.name === 'CastError';
  const isDup = err?.code === 11000;
  const isMulter = err?.name === 'MulterError' || err?.code === 'LIMIT_FILE_SIZE' || err?.code === 'LIMIT_UNEXPECTED_FILE';
  let status = err instanceof HttpError ? err.statusCode : 500;
  let message = err instanceof HttpError ? err.message : 'Internal server error';
  let details = err instanceof HttpError ? err.details : undefined;
  if (!(err instanceof HttpError) && typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    status = err.status;
    message = status === 404 ? 'Not found' : err.message || 'Request failed';
  }
  if (isMulter) {
    status = 400;
    if (err.code === 'LIMIT_FILE_SIZE') message = 'Uploaded file is too large.';
    else message = err.message || 'Invalid upload.';
  }
  // Multer fileFilter custom errors come through as plain Error
  if (!isMulter && !(err instanceof HttpError) && err?.message === 'Only image files are allowed') {
    status = 400;
    message = err.message;
  }

  if (isZod) {
    status = 400;
    message = 'Validation failed';
    details = err.issues?.map(i => `${i.path.join('.') || 'body'}: ${i.message}`) || ['Invalid request'];
  } else if (isMongooseValidation) {
    status = 400;
    message = 'Validation failed';
    details = Object.values(err.errors).map((e) => e.message);
  } else if (isCast) {
    status = 400;
    message = 'Invalid identifier';
  } else if (isDup) {
    status = 409;
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    message = `A record with this ${field} already exists`;
  }

  // Unexpected 5xx errors must be observable in production too (no stack is
  // ever sent to the client).
  if (status >= 500) {
    console.error(`[${new Date().toISOString()}] ${err?.stack || err}`);
  }
  res.status(status).json({ success: false, message, ...(details ? { details } : {}) });
}
