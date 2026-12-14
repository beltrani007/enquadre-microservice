import 'dotenv/config';

process.env['NODE_ENV'] = 'test';
process.env['LOG_LEVEL'] = 'silent';
process.env['MAIL_DRIVER'] = 'memory';
process.env['DATABASE_URL'] ??= 'postgresql://enquadre:enquadre@localhost:5432/enquadre';
process.env['APP_URL'] ??= 'http://localhost:5173';
process.env['API_URL'] ??= 'http://localhost:3000';
// Fixed secret for tests only.
process.env['JOBS_SECRET'] ??= 'test-jobs-secret-0123456789abcdef';
// Fixed key for tests only; never use it anywhere else.
process.env['ENCRYPTION_KEYS'] ??= `1:${Buffer.alloc(32, 1).toString('base64')}`;
