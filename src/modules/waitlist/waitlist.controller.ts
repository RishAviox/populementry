import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

import { WaitlistService } from './waitlist.service';

export class WaitlistController {
    /**
     * Gets the waitlist summary for the authenticated user.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async getWaitlistSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const summary = await WaitlistService.getSummary(req.user!.email);

            res.status(StatusCodes.OK).json(summary);
        } catch (error) {
            next(error);
        }
    }


    /**
     * Gets the leaderboard for the top referrers.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async getLeaderboard(req: Request, res: Response, next: NextFunction): Promise<void> {
        let { page = 1, limit = 10, pageSize } = req.query;

        // If pageSize is provided, use it as limit
        if (pageSize) {
            limit = pageSize;
        }

        try {
            const result = await WaitlistService.getLeaderboard(Number(page), Number(limit));

            res.status(StatusCodes.OK).json(result);
        } catch (error) {
            next(error);
        }
    }
}
