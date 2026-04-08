import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

import { AuthService } from './auth.service';

export class AuthController {
    /**
     * Sends a magic login link to the user's email.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async requestMagicLink(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { email } = req.body;

        try {
            const result = await AuthService.sendMagicLink(email);

            res.status(StatusCodes.OK).json({ message: 'Magic link email sent successfully', result });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Verifies the magic link token and sets a session cookie.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async verifyMagicLink(req: Request, res: Response, next: NextFunction): Promise<void> {
        const { token } = req.body;

        try {
            const sessionToken = await AuthService.verifyAndIssueSessionToken(token);

            res
                .cookie('access_token', sessionToken, {
                    httpOnly: true,
                    secure: process.env.NODE_ENV === 'production',
                    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax', // Use 'lax' for cross-origin in development
                    maxAge: 60 * 60 * 1000, // 1 hour
                })
                .status(StatusCodes.OK)
                .json({ message: 'Login successful', token: sessionToken });
        } catch (error) {
            next(error);
        }
    }

    /**
     * Logs the user out by clearing the session cookie.
     * 
     * @param req - The HTTP request object.
     * @param res - The HTTP response object.
     * @param next - The next middleware function.
     */
    static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            res.clearCookie('access_token');
            res.status(StatusCodes.OK).json({ message: 'Logged out successfully' });
        } catch (error) {
            next(error);
        }
    }
}
