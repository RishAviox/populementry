import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

import { FundingController } from './funding.controller';
import { FundingService } from './funding.service';

jest.mock('./funding.service');

interface CustomRequest extends Request {
    user?: { id: string; email: string };
}

describe('FundingController', () => {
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

    describe('startFunding', () => {
        it('should respond with a success message and clientSecret (default method=stripe)', async () => {
            mockReq.body = { amountCents: 2500 }; // no method provided -> defaults to 'stripe'

            (FundingService.startFunding as jest.Mock).mockResolvedValue({ clientSecret: 'secret_abc123' });

            await FundingController.startFunding(mockReq as Request, mockRes as Response, mockNext);

            expect(FundingService.startFunding).toHaveBeenCalledWith(mockUser.id, 2500, 'stripe');
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({
                message: 'Funding started successfully',
                clientSecret: 'secret_abc123',
            });
        });

        it('should respond with a success message and approvalUrl (method=paypal)', async () => {
            mockReq.body = { amountCents: 3000, method: 'paypal' };

            (FundingService.startFunding as jest.Mock).mockResolvedValue({ approvalUrl: 'https://paypal/approve/abc' });

            await FundingController.startFunding(mockReq as Request, mockRes as Response, mockNext);

            expect(FundingService.startFunding).toHaveBeenCalledWith(mockUser.id, 3000, 'paypal');
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({
                message: 'Funding started successfully',
                approvalUrl: 'https://paypal/approve/abc',
            });
        });

        it('should handle errors by passing them to next()', async () => {
            const error = new Error('Unexpected error');
            mockReq.body = { amountCents: 2500, method: 'stripe' };

            (FundingService.startFunding as jest.Mock).mockRejectedValue(error);

            await FundingController.startFunding(mockReq as Request, mockRes as Response, mockNext);

            expect(FundingService.startFunding).toHaveBeenCalledWith(mockUser.id, 2500, 'stripe');
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('handleStripeWebhook', () => {
        it('should return the response from the webhook service', async () => {
            (FundingService.handleStripeWebhook as jest.Mock).mockResolvedValue({ received: true });

            await FundingController.handleStripeWebhook(mockReq as Request, mockRes as Response, mockNext);

            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ received: true });
        });

        it('should handle errors by passing them to the next function', async () => {
            const error = new Error('Unexpected error');

            (FundingService.handleStripeWebhook as jest.Mock).mockRejectedValue(error);

            await FundingController.handleStripeWebhook(mockReq as Request, mockRes as Response, mockNext);

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('handlePayPalWebhook', () => {
        it('should return the response from the PayPal webhook service', async () => {
            (FundingService.handlePayPalWebhook as jest.Mock).mockResolvedValue({ received: true });

            await FundingController.handlePayPalWebhook(mockReq as Request, mockRes as Response, mockNext);

            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ received: true });
        });

        it('should handle errors by passing them to the next function', async () => {
            const error = new Error('Unexpected error');

            (FundingService.handlePayPalWebhook as jest.Mock).mockRejectedValue(error);

            await FundingController.handlePayPalWebhook(mockReq as Request, mockRes as Response, mockNext);

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('capturePayPalOrder', () => {
        it('should capture the PayPal order and return success response', async () => {
            const mockOrderId = 'order-id-123';

            mockReq.body = { orderId: mockOrderId };
            (FundingService.capturePayPalOrder as jest.Mock).mockResolvedValue(undefined);

            await FundingController.capturePayPalOrder(mockReq as Request, mockRes as Response, mockNext);

            expect(FundingService.capturePayPalOrder).toHaveBeenCalledWith(mockOrderId);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'PayPal order captured successfully' });
        });
        it('should handle errors by passing them to the next function', async () => {
            const error = new Error('Capture failed');
            mockReq.body = { orderId: 'order-id-123' };

            (FundingService.capturePayPalOrder as jest.Mock).mockRejectedValue(error);

            await FundingController.capturePayPalOrder(mockReq as Request, mockRes as Response, mockNext);

            expect(FundingService.capturePayPalOrder).toHaveBeenCalledWith('order-id-123');
            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getFundingSummary', () => {
        it('should return the funding summary', async () => {
            (FundingService.getFundingSummary as jest.Mock).mockResolvedValue({
                funded: true,
                totalFundedCents: 10000,
                accountTier: 'insider',
                matchBonusCents: 10000,
                bonusFreeTrades: 500,
            });

            await FundingController.getFundingSummary(mockReq as Request, mockRes as Response, mockNext);

            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith(expect.objectContaining({
                message: 'Funding summary retrieved successfully',
                funded: true,
                accountTier: 'insider',
            }));
        });

        it('should return a default summary if no funding data exists', async () => {
            (FundingService.getFundingSummary as jest.Mock).mockResolvedValue({
                funded: false,
                totalFundedCents: 0,
                accountTier: null,
                matchBonusCents: 0,
                bonusFreeTrades: 0,
            });

            await FundingController.getFundingSummary(mockReq as Request, mockRes as Response, mockNext);

            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith(expect.objectContaining({
                message: 'Funding summary retrieved successfully',
                funded: false,
                accountTier: null,
            }));
        });

        it('should handle errors by passing them to the next function', async () => {
            const error = new Error('Unexpected error');

            (FundingService.getFundingSummary as jest.Mock).mockRejectedValue(error);

            await FundingController.getFundingSummary(mockReq as Request, mockRes as Response, mockNext);

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getFundingTransactions', () => {
        it('should return a paginated list of transactions for the user', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const paginatedResult = {
                data: [
                    {
                        id: 'txn-2',
                        user: user,
                        amountCents: 2000,
                        currency: 'USD',
                        status: 'completed',
                        method: 'stripe',
                        metadata: { stripePaymentIntentId: 'pi_456' },
                        createdAt: new Date('2025-01-02'),
                        updatedAt: new Date('2025-01-02'),
                    },
                    {
                        id: 'txn-1',
                        user: user,
                        amountCents: 1000,
                        currency: 'USD',
                        status: 'completed',
                        method: 'stripe',
                        metadata: { stripePaymentIntentId: 'pi_123' },
                        createdAt: new Date('2025-01-01'),
                        updatedAt: new Date('2025-01-01'),
                    },
                ],
                pagination: {
                    page: 1,
                    limit: 10,
                    total: 2,
                    totalPages: 1,
                    hasMore: false,
                },
            };

            mockReq.query = { page: '1', limit: '10' };
            mockReq.user = user;

            (FundingService.getFundingTransactions as jest.Mock).mockResolvedValue(paginatedResult);

            await FundingController.getFundingTransactions(mockReq as Request, mockRes as Response, mockNext);

            expect(FundingService.getFundingTransactions).toHaveBeenCalledWith(user.id, 1, 10);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({
                message: 'Funding transactions retrieved successfully',
                transactions: paginatedResult,
            });
        });

        it('should use default pagination values if query params are missing', async () => {
            const user = {
                id: 'user-id',
                email: 'user@example.com',
                referralCode: 'generated-referral-code',
                referrals: 0,
                joinedAt: new Date(),
                priority: new Date().getTime(),
                version: 1,
                confirmed: false,
                lastMilestone: 0,
                lastProgressEmailSent: Date.now(),
                funded: false,
                totalFundedCents: 0,
                fundingTier: null,
                fundedAt: null,
            };

            const paginatedResult = {
                data: [],
                pagination: {
                    page: 1,
                    limit: 10,
                    total: 0,
                    totalPages: 0,
                    hasMore: false,
                },
            };

            mockReq.query = {};
            mockReq.user = user;

            (FundingService.getFundingTransactions as jest.Mock).mockResolvedValue(paginatedResult);

            await FundingController.getFundingTransactions(mockReq as Request, mockRes as Response, mockNext);

            expect(FundingService.getFundingTransactions).toHaveBeenCalledWith(user.id, 1, 10);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({
                message: 'Funding transactions retrieved successfully',
                transactions: paginatedResult,
            });
        });

        it('should handle errors by passing them to the next function', async () => {
            const error = new Error('Unexpected error');
            mockReq.query = { page: '1', limit: '10' };
            mockReq.user = { id: 'user-id', email: 'user@example.com' };

            (FundingService.getFundingTransactions as jest.Mock).mockRejectedValue(error);

            await FundingController.getFundingTransactions(mockReq as Request, mockRes as Response, mockNext);

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getFundingActivity', () => {
        it('should return a cursor-paginated list of global funding activity', async () => {
            const result = {
                data: [
                    {
                        user: {
                            firstName: 'John',
                            lastName: 'Doe',
                            email: 'j***@example.com'
                        },
                        amount: 2000,
                        createdAt: new Date('2025-01-02'),
                    },
                    {
                        user: {
                            firstName: 'Jane',
                            lastName: 'Smith',
                            email: 's***@example.com'
                        },
                        amount: 1000,
                        createdAt: new Date('2025-01-01'),
                    },
                ],
                pageInfo: {
                    nextCursor: '2025-01-01T00:00:00.000Z',
                    hasMore: true,
                },
            };

            mockReq.query = { limit: '10', before: '2025-01-03T00:00:00.000Z' };

            (FundingService.getAllFundingActivity as jest.Mock).mockResolvedValue(result);

            await FundingController.getFundingActivity(mockReq as Request, mockRes as Response, mockNext);

            // Should now pass the user ID from the request
            expect(FundingService.getAllFundingActivity).toHaveBeenCalledWith(10, '2025-01-03T00:00:00.000Z', mockUser.id);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Funding activity retrieved successfully', ...result });
        });

        it('should support pageSize as an alias for limit', async () => {
            const result = {
                data: [],
                pageInfo: {
                    hasMore: false,
                },
            };

            mockReq.query = { pageSize: '20' };

            (FundingService.getAllFundingActivity as jest.Mock).mockResolvedValue(result);

            await FundingController.getFundingActivity(mockReq as Request, mockRes as Response, mockNext);

            // Should use pageSize value (20)
            expect(FundingService.getAllFundingActivity).toHaveBeenCalledWith(20, undefined, mockUser.id);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Funding activity retrieved successfully', ...result });
        });

        it('should use default limit when query param is missing', async () => {
            const result = {
                data: [],
                pageInfo: {
                    hasMore: false,
                },
            };

            mockReq.query = {};

            (FundingService.getAllFundingActivity as jest.Mock).mockResolvedValue(result);

            await FundingController.getFundingActivity(mockReq as Request, mockRes as Response, mockNext);

            // Should now pass the user ID from the request
            expect(FundingService.getAllFundingActivity).toHaveBeenCalledWith(10, undefined, mockUser.id);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({ message: 'Funding activity retrieved successfully', ...result });
        });

        it('should handle errors by passing them to the next function', async () => {
            const error = new Error('Something went wrong');

            mockReq.query = { limit: '5' };

            (FundingService.getAllFundingActivity as jest.Mock).mockRejectedValue(error);

            await FundingController.getFundingActivity(mockReq as Request, mockRes as Response, mockNext);

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getFundingTiers', () => {
        it('should return all available funding tiers', async () => {
            const tiers = [
                {
                    name: 'starter',
                    thresholdCents: 1000,
                    matchBonusCents: 500,
                    bonusFreeTrades: 25,
                    inviteBeta: false,
                    invitePrivateSale: false,
                    inviteInvestorRound: false,
                },
                {
                    name: 'mover',
                    thresholdCents: 2500,
                    matchBonusCents: 1500,
                    bonusFreeTrades: 50,
                    inviteBeta: false,
                    invitePrivateSale: false,
                    inviteInvestorRound: false,
                },
                {
                    name: 'builder',
                    thresholdCents: 5000,
                    matchBonusCents: 5000,
                    bonusFreeTrades: 100,
                    inviteBeta: true,
                    invitePrivateSale: false,
                    inviteInvestorRound: false,
                },
                {
                    name: 'insider',
                    thresholdCents: 10000,
                    matchBonusCents: 10000,
                    bonusFreeTrades: 500,
                    inviteBeta: true,
                    invitePrivateSale: true,
                    inviteInvestorRound: false,
                },
                {
                    name: 'backer',
                    thresholdCents: 500000,
                    matchBonusCents: 50000,
                    bonusFreeTrades: 1000,
                    inviteBeta: true,
                    inviteInvestorRound: true,
                    invitePrivateSale: true,
                },
            ];

            (FundingService.getFundingTiers as jest.Mock).mockResolvedValue(tiers);

            await FundingController.getFundingTiers(mockReq as Request, mockRes as Response, mockNext);

            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith({
                message: 'Funding tiers retrieved successfully',
                tiers,
            });
        });

        it('should handle errors by passing them to the next function', async () => {
            const error = new Error('Unexpected error');

            (FundingService.getFundingTiers as jest.Mock).mockRejectedValue(error);

            await FundingController.getFundingTiers(mockReq as Request, mockRes as Response, mockNext);

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });
});
