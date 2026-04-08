import { NextFunction, Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';

import { ReferralService } from './referral.service';

export class ReferralController {
    /**
     * Get all available referral tiers.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async getReferralTiers(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const tiers = await ReferralService.getReferralTiers();

            res.status(StatusCodes.OK).json({ message: 'Referral reward tiers retrieved successfully', tiers });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Retrieves a paginated summary of a user's referrals.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async getReferralSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { page = 1, limit = 10 } = req.query;

        try {
            const userId = req.user!.id;
            const result = await ReferralService.getReferrals(userId, Number(page), Number(limit));

            res.status(StatusCodes.OK).json({ message: 'Referral summary retrieved successfully', ...result });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Get referral activity for the authenticated user.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async getReferralActivity(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { limit = '10', before } = req.query;

        try {
            const userId = req.user!.id;
            const numericLimit = Number(limit);
            const result = await ReferralService.getAllReferralActivity(numericLimit, before as string | undefined, userId);

            res.status(StatusCodes.OK).json({ message: 'Referral activity retrieved successfully', ...result});
        } catch (error) {
            next(error);
        }
    }

    /**
     * Request an invite via email.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async requestInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { inviteeEmail, referralCode } = req.body;

        try {
            const result = await ReferralService.requestInvite(inviteeEmail, referralCode);

            res.status(StatusCodes.OK).json({ message: 'Invite link email sent successfully', result });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Confirm an invite using a token.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async confirmInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { token, referralCode } = req.query;

        try {
            const result = await ReferralService.confirmInvite(token as string, referralCode as string);

            res.status(StatusCodes.OK).json({ message: 'Invite confirmed successfully and invitee registered', result });
        } catch (error) {
            next(error);
        }
    }
}
