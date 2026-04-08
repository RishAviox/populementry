import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

import logger from '../logger';

const errorHandlingMiddleware = (err: any, req: Request, res: Response, next: NextFunction) => {
    // Log the error details for debugging purposes
    logger.error(`Error occurred: ${err.message} - Stack: ${err.stack}`);

    // Special case: always return 200 OK for Stripe webhooks
    if (req.path.includes('/webhooks/stripe')) {
        res.status(StatusCodes.OK).json({ received: true });

        return;
    }

    // Use the status from the error if provided, or default to 500
    const status = err.status || StatusCodes.INTERNAL_SERVER_ERROR;

    // Send a response to the client with the error message and status
    res.status(status).json({
        error: {
            message: err.message || 'An unexpected error occurred',
        },
    });
};

export default errorHandlingMiddleware;
