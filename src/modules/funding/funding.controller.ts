import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';
import { FundingService } from './funding.service';
import logger from '../../common/logger';

export class FundingController {
    /**
     * Start a new funding transaction.
     *
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async startFunding(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { amountCents, method = 'stripe' } = req.body;

        try {
            const result = await FundingService.startFunding(req.user!.id, amountCents, method);

            res.status(StatusCodes.OK).json({ message: 'Funding started successfully', ...result });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Handle incoming Stripe webhook events.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async handleStripeWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const response = await FundingService.handleStripeWebhook(req);

            res.status(StatusCodes.OK).json(response);
        } catch (error) {
            next(error);
        }
    }

    /**
     * Handle incoming PayPal webhook events.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async handlePayPalWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const response = await FundingService.handlePayPalWebhook(req);

            res.status(StatusCodes.OK).json(response);
        } catch (error) {
            next(error);
        }
    }

    /**
     * Capture a PayPal order after a successful transaction.
     * 
     * @param req - The HTTP request object containing the order ID.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async capturePayPalOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            await FundingService.capturePayPalOrder(req.body.orderId);
            res.status(StatusCodes.OK).json({ message: 'PayPal order captured successfully' });
        } catch (error) {
            next(error);
        }
    }


    /**
     * Get the user's funding summary.
     *
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async getFundingSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const summary = await FundingService.getFundingSummary(req.user!.id);

            logger.info(`Funding summary retrieved for user ${req.user!.id}:`, {
                funded: summary.funded,
                totalFundedCents: summary.totalFundedCents,
                accountTier: summary.accountTier,
                matchBonusCents: summary.matchBonusCents,
            });

            res.status(StatusCodes.OK).json({ message: 'Funding summary retrieved successfully', ...summary });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Get all funding transactions for the user.
     *
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async getFundingTransactions(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { page = 1, limit = 10 } = req.query;

        try {
            const transactions = await FundingService.getFundingTransactions(req.user!.id, Number(page), Number(limit));

            res.status(StatusCodes.OK).json({ message: 'Funding transactions retrieved successfully', transactions });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Get all funding activity across the waitlist using cursor-based pagination.
     *
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async getFundingActivity(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { limit, pageSize, before } = req.query;
        // Support pageSize as alias for limit
        const finalLimit = limit || pageSize || '10';

        try {
            // userId is always required now to filter by logged in user
            const userId = req.user!.id;

            logger.info(`Fetching funding activity for user ${userId} with limit ${finalLimit}`);

            const activity = await FundingService.getAllFundingActivity(Number(finalLimit), before as string | undefined, userId);

            res.status(StatusCodes.OK).json({ message: 'Funding activity retrieved successfully', ...activity });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Get all available funding tiers.
     *
     * @param _req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async getFundingTiers(_req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const tiers = await FundingService.getFundingTiers();

            res.status(StatusCodes.OK).json({ message: 'Funding tiers retrieved successfully', tiers });
        } catch (error) {
            next(error);
        }
    }
    /**
     * Verify a Stripe payment session.
     *
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async verifyStripe(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { sessionId } = req.body;

        if (!sessionId) {
            res.status(StatusCodes.BAD_REQUEST).json({ message: 'Session ID is required' });
            return;
        }

        try {
            const verified = await FundingService.verifyStripePayment(sessionId);

            if (verified) {
                res.status(StatusCodes.OK).json({ message: 'Payment verified successfully', verified: true });
            } else {
                res.status(StatusCodes.OK).json({ message: 'Payment verification failed or pending', verified: false });
            }
        } catch (error) {
            next(error);
        }
    }

    /**
     * Refund the user's full balance.
     *
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async refund(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await FundingService.refundFullBalance(req.user!.id);

            res.status(StatusCodes.OK).json(result);
        } catch (error) {
            next(error);
        }
    }
}
