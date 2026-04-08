import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

export function requireUser(req: Request, res: Response, next: NextFunction) {
    if (!req.user || !req.user.id) {
        res.status(StatusCodes.UNAUTHORIZED).json({ error: 'Unauthorized' });

        return;
    }

    next();
}
