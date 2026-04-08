import request from 'supertest';

import server from '../../src/server';
import { seedUser } from '../helpers/db-utils';
import { generateReferralCode } from '../../src/common/utils/generate-referral-code';
import { generateToken } from '../helpers/generate-token-util';
import config from '../../src/config/config';

describe('waitlist', () => {
    describe('GET /summary', () => {
        it('should retrieve the user’s waitlist summary', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();
            const email = 'summaryuser@example.com';
        
            await seedUser({ email, referralCode }, token, 'ACCESS');
        
            const res = await request(server)
                .get('/api/v1/waitlist/summary')
                .set('Authorization', `Bearer ${token}`);
        
            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({
                email,
                referralCode,
                referralLink: `${config.FRONTEND_URL}/register?ref=${referralCode}`,
                position: expect.any(Number),
                progress: expect.any(Number),
                tier: expect.objectContaining({
                    name: expect.any(String),
                    type: expect.any(String),
                    amount: expect.any(Number),
                    maxPosition: expect.any(Number),
                }),
            });
        });

        it('should return 401 if user is not authenticated', async () => {
        const res = await request(server).get('/api/v1/waitlist/summary');

        expect(res.status).toBe(401);
        expect(res.body.error).toBe('Unauthorized');
        });
    });

    describe('GET /leaderboard', () => {
        it('should retrieve the leaderboard with default pagination', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();
            const email = 'leaderboarduser@example.com';

            await seedUser({ email, referralCode, referrals: 5 }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/waitlist/leaderboard')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body).toEqual(
                expect.objectContaining({
                    leaderboard: expect.arrayContaining([
                        expect.objectContaining({
                            rank: expect.any(Number),
                            displayName: expect.any(String),
                            referralCount: expect.any(Number),
                            joinedAt: expect.any(String),
                        }),
                    ]),
                }),
            );
        });

        it('should retrieve an empty leaderboard if no users exist', async () => {
            const token = generateToken();

            await seedUser({ email: 'nobody@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/waitlist/leaderboard?page=10&limit=10')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body).toEqual([]);
        });

        it('should return 401 if user is not authenticated', async () => {
            const res = await request(server).get('/api/v1/waitlist/leaderboard');

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });

        it('should return 400 for invalid query params', async () => {
            const token = generateToken();
            await seedUser({ email: 'user@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/waitlist/leaderboard?page=0&limit=0')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Page must be a positive integer' }),
                ])
            );
        })
    });
});
