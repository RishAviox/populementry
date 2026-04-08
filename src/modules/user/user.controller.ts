import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

import { UserService } from './user.service';

export class UserController {
    /**
     * Registers a new user in the system.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { email, referralCode } = req.body;

        try {
            if (referralCode) {
                await UserService.registerUserWithReferral(email, referralCode);
                res.status(StatusCodes.CREATED).json({ message: 'User registered successfully with referral' });
            } else {
                await UserService.registerUser(email);
                res.status(StatusCodes.CREATED).json({ message: 'User registered successfully' });
            }
        } catch (error) {
            next(error);
        }
    }

    /**
     * Confirms the email of a new user.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async confirmRegistration(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { token, referralCode } = req.query;

        try {
            const result = await UserService.confirmRegistration(token as string, typeof referralCode === 'string' ? referralCode : undefined);

            res.status(StatusCodes.OK).json({ message: 'Email confirmed successfully', result });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Resends the confirmation email for a user.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async resendConfirmationEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { email } = req.body;

        try {
            const result = await UserService.resendConfirmationEmail(email);

            res.status(StatusCodes.OK).json({ message: 'Confirmation email resent successfully', result });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Updates the names of a user.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async updateNames(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { FNAME, LNAME } = req.body;
    
        try {
            const result = await UserService.updateNames(req.user!.email, FNAME, LNAME);
    
            res.status(StatusCodes.OK).json(result);
        } catch (error) {
            next(error);
        }
    }

    /**
     * Resets the referral code for a user.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async resetReferralCode(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            await UserService.resetReferralCode(req.user!.email);
    
            res.status(StatusCodes.OK).json({ message: 'Referral code reset successfully' });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Resends a user's referral link email.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async resendReferralLink(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const result = await UserService.resendReferralLink(req.user!.email);
    
            res.status(StatusCodes.OK).json({ message: 'Referral link email resent successfully', result });
        } catch (error) {
            next(error);
        }
    }
}
