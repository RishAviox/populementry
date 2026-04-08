import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

jest.mock('./auth.service');

describe('AuthController', () => {
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let mockNext: NextFunction;

    beforeEach(() => {
        mockReq = {};
        mockRes = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn(),
            cookie: jest.fn().mockReturnThis(),
        };
        mockNext = jest.fn();
        jest.clearAllMocks();
    });

    describe('requestMagicLink', () => {
        it('should successfully send a magic link', async () => {
            const email = 'user@example.com';
            const result = { sent: true };

            mockReq.body = { email };

            (AuthService.sendMagicLink as jest.Mock).mockResolvedValueOnce(result);

            await AuthController.requestMagicLink(mockReq as Request, mockRes as Response, mockNext);

            expect(AuthService.sendMagicLink).toHaveBeenCalledWith(email);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Magic link email sent successfully', result });
        });

        it('should handle errors when sending a magic link', async () => {
            const email = 'user@example.com';
            const error = new Error('Failed to send');

            mockReq.body = { email };

            (AuthService.sendMagicLink as jest.Mock).mockRejectedValueOnce(error);

            await AuthController.requestMagicLink(mockReq as Request, mockRes as Response, mockNext);

            expect(AuthService.sendMagicLink).toHaveBeenCalledWith(email);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('verifyMagicLink', () => {
        it('should successfully verify token and set cookie', async () => {
            const token = 'valid-token';
            const sessionToken = 'session-jwt';

            mockReq.body = { token };

            (AuthService.verifyAndIssueSessionToken as jest.Mock).mockResolvedValueOnce(sessionToken);

            await AuthController.verifyMagicLink(mockReq as Request, mockRes as Response, mockNext);

            expect(AuthService.verifyAndIssueSessionToken).toHaveBeenCalledWith(token);
            expect(mockRes.cookie).toHaveBeenCalledWith(
                'access_token',
                sessionToken,
                expect.objectContaining({
                    httpOnly: true,
                    secure: process.env.NODE_ENV === 'production',
                    sameSite: 'strict',
                    maxAge: 60 * 60 * 1000,
                })
            );
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Login successful' });
        });

        it('should handle errors when verifying token', async () => {
            const token = 'invalid-token';
            const error = new Error('Invalid token');

            mockReq.body = { token };

            (AuthService.verifyAndIssueSessionToken as jest.Mock).mockRejectedValueOnce(error);

            await AuthController.verifyMagicLink(mockReq as Request, mockRes as Response, mockNext);

            expect(AuthService.verifyAndIssueSessionToken).toHaveBeenCalledWith(token);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });
});
