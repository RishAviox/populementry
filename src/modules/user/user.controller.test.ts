import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

import { UserController } from './user.controller';
import { UserService } from './user.service';

jest.mock('./user.service');

interface CustomRequest extends Request {
    user?: { id: string; email: string };
}

describe('UserController', () => {
    const mockUser = { id: 'user-id', email: 'user@example.com' };

    let mockReq = { user: mockUser } as Partial<CustomRequest>;
    let mockRes: Partial<Response>;
    let mockNext: NextFunction;

    beforeEach(() => {
        mockReq = { user: mockUser };
        mockRes = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn(),
        };

        mockNext = jest.fn();

        jest.clearAllMocks();
    });

    describe('register', () => {
        it('should successfully register a new user', async () => {
            mockReq.body = { email: 'user@example.com' };
            (UserService.registerUser as jest.Mock).mockResolvedValueOnce({});

            await UserController.register(mockReq as Request, mockRes as Response, mockNext);

            expect(UserService.registerUser).toHaveBeenCalledWith('user@example.com');
            expect(mockRes.status).toHaveBeenCalledWith(201);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'User registered successfully' });
        });

        it('should successfully register a user with a referral code', async () => {
            mockReq.body = { email: 'user@example.com', referralCode: 'valid-referral-code' };
            (UserService.registerUserWithReferral as jest.Mock).mockResolvedValueOnce(undefined);

            await UserController.register(mockReq as Request, mockRes as Response, mockNext);

            expect(UserService.registerUserWithReferral).toHaveBeenCalledWith('user@example.com', 'valid-referral-code');
            expect(UserService.registerUser).not.toHaveBeenCalled();
            expect(mockRes.status).toHaveBeenCalledWith(201);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'User registered successfully with referral' });
        });

        it('should handle errors by passing them to the next function', async () => {
            const email = 'user@example.com';
            const error = new Error('Unexpected error');

            mockReq.body = { email };
            (UserService.registerUser as jest.Mock).mockRejectedValueOnce(error);

            await UserController.register(mockReq as Request, mockRes as Response, mockNext);

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('confirmRegistration', () => {
        it('should successfully confirm user registration', async () => {
            const token = 'valid-token';
            const result = { success: true };

            mockReq.query = { token };
            (UserService.confirmRegistration as jest.Mock).mockResolvedValueOnce(result);

            await UserController.confirmRegistration(mockReq as Request, mockRes as Response, mockNext);

            expect(UserService.confirmRegistration).toHaveBeenCalledWith(token, undefined);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Email confirmed successfully', result });
        });

        it('should handle errors by passing them to the next function', async () => {
            const token = 'valid-token';
            const error = new Error('Unexpected error');

            mockReq.query = { token };
            (UserService.confirmRegistration as jest.Mock).mockRejectedValueOnce(error);

            await UserController.confirmRegistration(mockReq as Request, mockRes as Response, mockNext);

            expect(UserService.confirmRegistration).toHaveBeenCalledWith(token, undefined);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('resendConfirmationEmail', () => {
        it('should successfully resend confirmation email', async () => {
            const email = 'user@example.com';
            const result = { success: true };

            mockReq.body = { email };
            (UserService.resendConfirmationEmail as jest.Mock).mockResolvedValueOnce(result);

            await UserController.resendConfirmationEmail(mockReq as Request, mockRes as Response, mockNext);

            expect(UserService.resendConfirmationEmail).toHaveBeenCalledWith(email);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Confirmation email resent successfully', result });
        });

        it('should handle errors by passing them to the next function', async () => {
            const email = 'user@example.com';
            const error = new Error('Unexpected error');

            mockReq.body = { email };
            (UserService.resendConfirmationEmail as jest.Mock).mockRejectedValueOnce(error);

            await UserController.resendConfirmationEmail(mockReq as Request, mockRes as Response, mockNext);

            expect(UserService.resendConfirmationEmail).toHaveBeenCalledWith(email);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('updateNames', () => {
        it('should update user names successfully and return a success message', async () => {
            const email = 'test@example.com';
            const FNAME = 'Bruce';
            const LNAME = 'Wayne';
    
            mockReq.user = { email } as any;
            mockReq.body = { FNAME, LNAME };
            (UserService.updateNames as jest.Mock).mockResolvedValueOnce({ message: 'User names updated successfully' });
    
            await UserController.updateNames(mockReq as Request, mockRes as Response, mockNext);
    
            expect(UserService.updateNames).toHaveBeenCalledWith(email, FNAME, LNAME);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'User names updated successfully' });
        });
    
        it('should handle errors by passing them to the next function', async () => {
            const email = 'test@example.com';
            const FNAME = 'Bruce';
            const LNAME = 'Wayne';
            const error = new Error('Unexpected error');
    
            mockReq.user = { email } as any;
            mockReq.body = { FNAME, LNAME };
            (UserService.updateNames as jest.Mock).mockRejectedValueOnce(error);
    
            await UserController.updateNames(mockReq as Request, mockRes as Response, mockNext);
    
            expect(UserService.updateNames).toHaveBeenCalledWith(email, FNAME, LNAME);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('resetReferralCode', () => {
        it('should successfully reset referral code', async () => {
            const email = 'user@example.com';
            mockReq.user = { email } as any;
            (UserService.resetReferralCode as jest.Mock).mockResolvedValueOnce({});
    
            await UserController.resetReferralCode(mockReq as Request, mockRes as Response, mockNext);
    
            expect(UserService.resetReferralCode).toHaveBeenCalledWith(email);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Referral code reset successfully' });
        });
    
        it('should handle errors by passing them to the next function', async () => {
            const email = 'user@example.com';
            const error = new Error('Unexpected error');
            mockReq.user = { email } as any;
            (UserService.resetReferralCode as jest.Mock).mockRejectedValueOnce(error);
    
            await UserController.resetReferralCode(mockReq as Request, mockRes as Response, mockNext);
    
            expect(UserService.resetReferralCode).toHaveBeenCalledWith(email);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('resendReferralLink', () => {
        it('should successfully resend the referral link', async () => {
            const email = 'validuser@example.com';
            const result = { message: 'Referral link sent successfully' };
    
            mockReq.user = { email } as any;
            (UserService.resendReferralLink as jest.Mock).mockResolvedValueOnce(result);
    
            await UserController.resendReferralLink(mockReq as Request, mockRes as Response, mockNext);
    
            expect(UserService.resendReferralLink).toHaveBeenCalledWith(email);
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Referral link email resent successfully', result });
        });
    
        it('should handle error when resending referral link', async () => {
            const email = 'invaliduser@example.com';
            const error = new Error('Unexpected error');
    
            mockReq.user = { email } as any;
            (UserService.resendReferralLink as jest.Mock).mockRejectedValueOnce(error);
    
            await UserController.resendReferralLink(mockReq as Request, mockRes as Response, mockNext);
    
            expect(UserService.resendReferralLink).toHaveBeenCalledWith(email);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });
});
