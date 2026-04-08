import { createLogger, format, transports } from 'winston';

// Define the custom settings for each transport (file, console)
const customFormat = format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.printf(({ timestamp, level, message, stack }) => {
        return `${timestamp} [${level}]: ${stack || message}`;
    })
);

// Create the Winston logger instance
const logger = createLogger({
    level: 'info',
    format: customFormat,
    transports: []
});

// Configure transports based on the environment
if (process.env.NODE_ENV === 'test') {
    logger.silent = true;
} else {
    logger.add(new transports.Console({
        format: format.combine(
            format.colorize(),
            customFormat
        )
    }));
    logger.add(new transports.File({ filename: 'logs/error.log', level: 'error' }));
    logger.add(new transports.File({ filename: 'logs/combined.log' }));
}

// Add exception handlers (can be environment-agnostic)
logger.exceptions.handle(
    new transports.File({ filename: 'logs/exceptions.log' })
);

export default logger;
