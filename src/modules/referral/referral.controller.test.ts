import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

import { ReferralController } from './referral.controller';
import { ReferralService } from './referral.service';

jest.mock('./referral.service');

interface CustomRequest extends Request {
    user?: { id: string; email: string };
}

describe('ReferralController', () => {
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
    
    describe('getReferralTiers', () => {
        it('should successfully retrieve referral tiers', async () => {
            const tiers = [
                {
                    name: 'Top Referrer',
                    maxPosition: 1,
                    type: 'Stocks',
                    amount: 100000,
                    duration: null,
                    description: 'Top referrer receives 100,000 shares in Populemetry.',
                },
                {
                    name: 'Top 10',
                    maxPosition: 10,
                    type: 'Stocks',
                    amount: 10000,
                    duration: null,
                    description: 'Top 10 referrers receive 10,000 shares in Populemetry.',
                },
                {
                    name: 'Top 100',
                    maxPosition: 100,
                    type: 'Trades',
                    amount: Infinity,
                    duration: null,
                    description: 'Unlimited free trades forever.',
                },
                {
                    name: 'Top 200',
                    maxPosition: 200,
                    type: 'Trades',
                    amount: Infinity,
                    duration: 1,
                    description: 'Unlimited free trades for 1 year.',
                },
                {
                    name: 'Top 1,000',
                    maxPosition: 1000,
                    type: 'Trades',
                    amount: 1000,
                    duration: null,
                    description: '1,000 free trades at launch.',
                },
                {
                    name: 'Participant',
                    maxPosition: Infinity,
                    type: 'Trades',
                    amount: 10,
                    duration: null,
                    description: 'Everyone gets 10 free trades just for joining.',
                },
            ];
    
            (ReferralService.getReferralTiers as jest.Mock).mockResolvedValueOnce(tiers);
    
            await ReferralController.getReferralTiers(mockReq as Request, mockRes as Response, mockNext);
    
            expect(ReferralService.getReferralTiers).toHaveBeenCalled();
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Referral reward tiers retrieved successfully', tiers });
        });

        it('should handle error when retrieving referral tiers', async () => {
            const error = new Error('Unexpected error');

            (ReferralService.getReferralTiers as jest.Mock).mockRejectedValueOnce(error);

            await ReferralController.getReferralTiers(mockReq as Request, mockRes as Response, mockNext);

            expect(ReferralService.getReferralTiers).toHaveBeenCalled();
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getReferralSummary', () => {
        it('should successfully retrieve referral summary with default pagination', async () => {
            const mockUserId = 'user-id';
            const result = {
                data: [
                    {
                        referralId: 'referral-id-1',
                        email: 'masked@example.com',
                        confirmed: true,
                        createdAt: new Date('2023-01-01T00:00:00Z'),
                    },
                ],
                pagination: {
                    page: 1,
                    limit: 10,
                    total: 1,
                    totalPages: 1,
                    hasMore: false,
                },
            };

            mockReq.query = {}; // No page or limit provided
            mockReq.user = { id: mockUserId } as any;

            (ReferralService.getReferrals as jest.Mock).mockResolvedValueOnce(result);

            await ReferralController.getReferralSummary(mockReq as Request, mockRes as Response, mockNext);

            expect(ReferralService.getReferrals).toHaveBeenCalledWith(mockUserId, 1, 10);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Referral summary retrieved successfully', ...result });
        });

        it('should retrieve referral summary with explicit pagination params', async () => {
            const mockUserId = 'user-id';
            const result = {
                data: [],
                pagination: {
                    page: 2,
                    limit: 5,
                    total: 10,
                    totalPages: 2,
                    hasMore: false,
                },
            };

            mockReq.query = { page: '2', limit: '5' };
            mockReq.user = { id: mockUserId } as any;

            (ReferralService.getReferrals as jest.Mock).mockResolvedValueOnce(result);

            await ReferralController.getReferralSummary(mockReq as Request, mockRes as Response, mockNext);

            expect(ReferralService.getReferrals).toHaveBeenCalledWith(mockUserId, 2, 5);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Referral summary retrieved successfully', ...result });
        });

        it('should handle error when retrieving referral summary', async () => {
            const error = new Error('Unexpected error');
            const mockUserId = 'user-id';

            mockReq.query = { page: '1', limit: '10' };
            mockReq.user = { id: mockUserId } as any;

            (ReferralService.getReferrals as jest.Mock).mockRejectedValueOnce(error);

            await ReferralController.getReferralSummary(mockReq as Request, mockRes as Response, mockNext);

            expect(ReferralService.getReferrals).toHaveBeenCalledWith(mockUserId, 1, 10);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getReferralActivity', () => {
        it('should successfully retrieve referral activity with default pagination', async () => {
            const result = {
                data: [
                    {
                        referrerEmail: 'r***@example.com',
                        referredEmail: 'j***@example.com',
                        createdAt: new Date('2023-01-01T00:00:00Z'),
                    },
                ],
                pageInfo: {
                    hasMore: false,
                    nextCursor: undefined,
                },
            };

            mockReq.query = {}; // No limit or before provided

            (ReferralService.getAllReferralActivity as jest.Mock).mockResolvedValueOnce(result);

            await ReferralController.getReferralActivity(mockReq as Request, mockRes as Response, mockNext);

            expect(ReferralService.getAllReferralActivity).toHaveBeenCalledWith(10, undefined);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Referral activity retrieved successfully', ...result });
        });

        it('should retrieve referral activity with explicit limit and before cursor', async () => {
            const result = {
                data: [],
                pageInfo: {
                    hasMore: false,
                    nextCursor: undefined,
                },
            };

            mockReq.query = { limit: '5', before: '2023-01-01T00:00:00.000Z' };

            (ReferralService.getAllReferralActivity as jest.Mock).mockResolvedValueOnce(result);

            await ReferralController.getReferralActivity(mockReq as Request, mockRes as Response, mockNext);

            expect(ReferralService.getAllReferralActivity).toHaveBeenCalledWith(5, '2023-01-01T00:00:00.000Z');
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Referral activity retrieved successfully', ...result });
        });

        it('should handle error when retrieving referral activity', async () => {
            const error = new Error('Unexpected error');

            mockReq.query = { limit: '10', before: '2023-01-01T00:00:00.000Z' };

            (ReferralService.getAllReferralActivity as jest.Mock).mockRejectedValueOnce(error);

            await ReferralController.getReferralActivity(mockReq as Request, mockRes as Response, mockNext);

            expect(ReferralService.getAllReferralActivity).toHaveBeenCalledWith(10, '2023-01-01T00:00:00.000Z');
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('requestInvite', () => {
        it('should successfully request an invite', async () => {
            const inviteeEmail = 'validuser@example.com';
            const referralCode = 'valid-referral-code';
            const result = { message: 'Invite requested successfully' };
    
            mockReq.body = { inviteeEmail, referralCode };
            (ReferralService.requestInvite as jest.Mock).mockResolvedValueOnce(result);
    
            await ReferralController.requestInvite(mockReq as Request, mockRes as Response, mockNext);
    
            expect(ReferralService.requestInvite).toHaveBeenCalledWith(inviteeEmail, referralCode);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Invite link email sent successfully', result });
        });

        it('should handle error when requesting invite', async () => {
            const inviteeEmail = 'validuser@example.com';
            const referralCode = 'valid-referral-code';
            const error = new Error('Unexpected error');

            mockReq.body = { inviteeEmail, referralCode };
            (ReferralService.requestInvite as jest.Mock).mockRejectedValueOnce(error);

            await ReferralController.requestInvite(mockReq as Request, mockRes as Response, mockNext);

            expect(ReferralService.requestInvite).toHaveBeenCalledWith(inviteeEmail, referralCode);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('confirmInvite', () => {
        it('should successfully confirm invite', async () => {
            const token = 'valid-token';
            const referralCode = 'valid-referral-code';
            const result = { message: 'Invite confirmed successfully' };
    
            mockReq.query = { token, referralCode };
            (ReferralService.confirmInvite as jest.Mock).mockResolvedValueOnce(result);
    
            await ReferralController.confirmInvite(mockReq as Request, mockRes as Response, mockNext);
    
            expect(ReferralService.confirmInvite).toHaveBeenCalledWith(token, referralCode);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Invite confirmed successfully and invitee registered', result });
        });

        it('should handle error when confirming invite', async () => {
            const token = 'invalid-token';
            const referralCode = 'valid-referral-code';
            const error = new Error('Unexpected error');

            mockReq.query = { token, referralCode };
            (ReferralService.confirmInvite as jest.Mock).mockRejectedValueOnce(error);

            await ReferralController.confirmInvite(mockReq as Request, mockRes as Response, mockNext);

            expect(ReferralService.confirmInvite).toHaveBeenCalledWith(token, referralCode);
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });
});
