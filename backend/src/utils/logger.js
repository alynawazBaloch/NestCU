/**
 * Leveled Logger for NestCU
 * Suppresses debug logs in production; keeps clean structured output with timestamps and request IDs.
 */

const LOG_LEVELS = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3
};

const currentLevel = () => {
  if (process.env.NODE_ENV === 'production') {
    return LOG_LEVELS[process.env.LOG_LEVEL || 'info'] ?? LOG_LEVELS.info;
  }
  return LOG_LEVELS.debug;
};

const formatMessage = (level, message, meta) => {
  const timestamp = new Date().toISOString();
  const reqId = meta?.reqId ? ` [${meta.reqId}]` : '';
  const metaStr = meta && Object.keys(meta).filter(k => k !== 'reqId').length > 0
    ? ` ${JSON.stringify(meta)}`
    : '';
  return `[${timestamp}] [${level.toUpperCase()}]${reqId} ${message}${metaStr}`;
};

const logger = {
  debug: (message, meta) => {
    if (currentLevel() <= LOG_LEVELS.debug) {
      console.log(formatMessage('debug', message, meta));
    }
  },
  info: (message, meta) => {
    if (currentLevel() <= LOG_LEVELS.info) {
      console.log(formatMessage('info', message, meta));
    }
  },
  warn: (message, meta) => {
    if (currentLevel() <= LOG_LEVELS.warn) {
      console.warn(formatMessage('warn', message, meta));
    }
  },
  error: (message, meta) => {
    if (currentLevel() <= LOG_LEVELS.error) {
      console.error(formatMessage('error', message, meta));
    }
  }
};

module.exports = logger;
