import 'dotenv/config';

process.env['NODE_ENV'] = 'test';
process.env['LOG_LEVEL'] = 'silent';
process.env['DATABASE_URL'] ??= 'postgresql://enquadre:enquadre@localhost:5432/enquadre';
