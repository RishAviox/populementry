import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';

import { WaitlistController } from './waitlist.controller';
import { WaitlistService } from './waitlist.service';

jest.mock('./waitlist.service');

interface CustomRequest extends Request {
    user?: { id: string; email: string };
}

describe('WaitlistController', () => {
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

    describe('getWaitlistSummary', () => {
        it('should return waitlist summary for the authenticated user', async () => {
            const summary = {
                email: 'user@example.com',
                referralCode: 'abc123',
                referralLink: 'https://example.com/register?ref=abc123',
                position: 5,
                progress: 3,
                tier: {
                    name: 'Top 100',
                    maxPosition: 100,
                    type: 'Trades',
                    amount: Infinity,
                    duration: null,
                    description: 'Unlimited free trades forever.',
                },
            };

            (WaitlistService.getSummary as jest.Mock).mockResolvedValueOnce(summary);

            await WaitlistController.getWaitlistSummary(mockReq as Request, mockRes as Response, mockNext);

            expect(WaitlistService.getSummary).toHaveBeenCalledWith('user@example.com');
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith(summary);
        });

        it('should handle errors by calling next with the error', async () => {
            const error = new Error('Unexpected error');

            (WaitlistService.getSummary as jest.Mock).mockRejectedValueOnce(error);

            await WaitlistController.getWaitlistSummary(mockReq as Request, mockRes as Response, mockNext);

            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });

    describe('getLeaderboard', () => {
        it('should return leaderboard with default pagination', async () => {
            const result = {
                leaderboard: [
                    { rank: 1, displayName: 'u***@example.com', referralCount: 5 },
                    { rank: 2, displayName: 'b***@example.com', referralCount: 3 },
                ],
                total: 2
            };

            (WaitlistService.getLeaderboard as jest.Mock).mockResolvedValueOnce(result);

            mockReq.query = {}; // default page = 1, limit = 10

            await WaitlistController.getLeaderboard(mockReq as Request, mockRes as Response, mockNext);

            expect(WaitlistService.getLeaderboard).toHaveBeenCalledWith(1, 10);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith(result);
        });

        it('should return leaderboard with specified pagination', async () => {
            const result = {
                leaderboard: [
                    { rank: 6, displayName: 'u***@example.com', referralCount: 1 },
                ],
                total: 10
            };

            // Test pageSize priority over limit
            mockReq.query = { page: '2', limit: '5', pageSize: '5' };

            (WaitlistService.getLeaderboard as jest.Mock).mockResolvedValueOnce(result);

            await WaitlistController.getLeaderboard(mockReq as Request, mockRes as Response, mockNext);

            expect(WaitlistService.getLeaderboard).toHaveBeenCalledWith(2, 5);
            expect(mockRes.status).toHaveBeenCalledWith(StatusCodes.OK);
            expect(mockRes.json).toHaveBeenCalledWith(result);
        });

        it('should handle errors by calling next with the error', async () => {
            const error = new Error('Leaderboard fetch failed');

            mockReq.query = {};

            (WaitlistService.getLeaderboard as jest.Mock).mockRejectedValueOnce(error);

            await WaitlistController.getLeaderboard(mockReq as Request, mockRes as Response, mockNext);


            expect(mockNext).toHaveBeenCalledWith(error);
        });
    });
});
