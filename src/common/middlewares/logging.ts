import logger from '../logger';
import { Request, Response, NextFunction } from 'express';

// Logging middleware function for Express
const loggingMiddleware = (req: Request, res: Response, next: NextFunction) => {
    // Log the incoming request details
    logger.info(`Incoming request: ${req.method} ${req.url} - Body: ${JSON.stringify(req.body)} - Params: ${JSON.stringify(req.params)}`);

    // Attach a listener for the 'finish' event to log response status
    res.on('finish', () => {
        logger.info(`Response: ${req.method} ${req.url} - Status: ${res.statusCode}`);
    });

    next();
};

export default loggingMiddleware;
