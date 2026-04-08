import request from 'supertest';

import server from '../../src/server';
import { seedUser, seedToken } from '../helpers/db-utils';
import { generateReferralCode } from '../../src/common/utils/generate-referral-code';
import { generateToken } from '../helpers/generate-token-util';


jest.mock('@sendgrid/mail', () => ({
    ...jest.requireActual('@sendgrid/mail'),
    setApiKey: jest.fn(),
    send: jest.fn().mockResolvedValue({})
}));

describe('referrals', () => {
    describe('GET /tiers', () => {
        it('should retrieve all referral tiers', async () => {
            const res = await request(server).get('/api/v1/referrals/tiers');

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Referral reward tiers retrieved successfully');
            expect(res.body.tiers).toEqual(expect.any(Array));
        });
    });

    describe('GET /summary', () => {
        it('should retrieve a paginated referral summary for the user', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'user@example.com', referralCode }, token, 'ACCESS');
            await request(server)
                .post('/api/v1/referrals/invite')
                .set('Authorization', `Bearer ${token}`)
                .send({ inviteeEmail: 'referral1@example.com', referralCode });
            await request(server)
                .post('/api/v1/referrals/invite')
                .set('Authorization', `Bearer ${token}`)
                .send({ inviteeEmail: 'referral2@example.com', referralCode });

                const res = await request(server)
                .get('/api/v1/referrals/summary')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Referral summary retrieved successfully');
            expect(res.body.data).toEqual(expect.any(Array));
            expect(res.body.pagination).toEqual(
                expect.objectContaining({
                    page: expect.any(Number),
                    limit: expect.any(Number),
                    total: expect.any(Number),
                    totalPages: expect.any(Number),
                    hasMore: expect.any(Boolean),
                })
            );
        });

        it('should return default pagination values when none are provided', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'user@example.com', referralCode }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/referrals/summary')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Referral summary retrieved successfully');
            expect(res.body.data).toEqual([]);
            expect(res.body.pagination).toEqual({
                page: 1,
                limit: 10,
                total: 0,
                totalPages: 0,
                hasMore: false,
            });
        });

        it('should return 401 if user is not authenticated', async () => {
            const res = await request(server).get('/api/v1/referrals/summary');

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });
    });

    describe('GET /activity', () => {
        it('should retrieve a cursor-paginated referral activity list', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'user@example.com', referralCode }, token, 'ACCESS');

            await request(server)
                .post('/api/v1/referrals/invite')
                .set('Authorization', `Bearer ${token}`)
                .send({ inviteeEmail: 'referral1@example.com', referralCode });

            await request(server)
                .post('/api/v1/referrals/invite')
                .set('Authorization', `Bearer ${token}`)
                .send({ inviteeEmail: 'referral2@example.com', referralCode });

            const res = await request(server)
                .get('/api/v1/referrals/activity')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Referral activity retrieved successfully');
            expect(res.body.data).toEqual(expect.any(Array));
            expect(res.body.pageInfo).toEqual(
                expect.objectContaining({
                    hasMore: expect.any(Boolean),
                })
            );
        });

        it('should use default limit if query param is not provided', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'user@example.com', referralCode }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/referrals/activity')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.data).toEqual(expect.any(Array));
            expect(res.body.pageInfo).toEqual(
                expect.objectContaining({
                    hasMore: expect.any(Boolean),
                })
            );
        });

        it('should return an empty list if no referral activity exists', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'user@example.com', referralCode }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/referrals/activity')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.data).toEqual([]);
            expect(res.body.pageInfo.hasMore).toBe(false);
            expect(res.body.pageInfo.nextCursor).toBeUndefined();
        });

        it('should return 401 if user is not authenticated', async () => {
            const res = await request(server).get('/api/v1/referrals/activity');

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });
    });

    describe('POST /invite', () => {
        it('should successfully request an invite for a new user', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'user@example.com', referralCode }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/referrals/invite')
                .set('Authorization', `Bearer ${token}`)
                .send({ inviteeEmail: 'invitee@example.com', referralCode });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Invite link email sent successfully');
        });

        it('should return a 409 error if the new user already exists', async () => {
            const token = generateToken();
            const referralCode1 = generateReferralCode();
            const referralCode2 = generateReferralCode();

            await seedUser({ email: 'user@example.com', referralCode: referralCode1 }, token, 'ACCESS');
            await seedUser({ email: 'existinguser@example.com', referralCode: referralCode2 });

            const res = await request(server)
                .post('/api/v1/referrals/invite')
                .set('Authorization', `Bearer ${token}`)
                .send({ inviteeEmail: 'existinguser@example.com', referralCode: referralCode1 });

            expect(res.status).toBe(409);
            expect(res.body.error.message).toBe('User already exists');
        });

        it('should return a 400 error if the email is invalid', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'user@example.com', referralCode }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/referrals/invite')
                .set('Authorization', `Bearer ${token}`)
                .send({ inviteeEmail: 'invalid-email', referralCode: generateReferralCode()});

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Email must be a valid email address' }),
                ])
            );
         });

         it('should return a 400 error if the referral code is invalid', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'user@example.com', referralCode }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/referrals/invite')
                .set('Authorization', `Bearer ${token}`)
                .send({ inviteeEmail: 'invalid-email@example.com', referralCode: 'invalid-referral-code' });

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Referral code must be a valid 12-character alphanumeric string' }),
                ])
            );
         });
    });

    describe('GET /invite/confirm', () => {
        it('should successfully confirm an invite', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'existinguser@example.com', referralCode });
            await seedToken(token, 'INVITE', 'newinvitee@example.com');

            const res = await request(server)
                .get('/api/v1/referrals/invite/confirm')
                .query({ token, referralCode });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Invite confirmed successfully and invitee registered');
        });

        it('should return a 409 error if the invitee is already registered', async () => {
            const token = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'existinguser@example.com', referralCode });
            await seedUser({ email: 'newinvitee@example.com', referralCode: generateReferralCode() });
            await seedToken(token, 'INVITE', 'newinvitee@example.com');

            const res = await request(server)
                .get('/api/v1/referrals/invite/confirm')
                .query({ token, referralCode });

                expect(res.status).toBe(409);
            expect(res.body.error.message).toBe('User already exists');
        });

        it('should return a 400 error if the token is invalid', async () => {
            const referralCode = generateReferralCode();

            const res = await request(server)
                .get('/api/v1/referrals/invite/confirm')
                .query({ token: 'invalid-token', referralCode });

                expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Token must be a valid 64-character string' }),
                ])
            );
        });

        it('should return a 400 error if the referral code is invalid', async () => {
            const token = generateToken();

            const res = await request(server)
                .get('/api/v1/referrals/invite/confirm')
                .query({ token, referralCode: 'invalid-ref' });

                expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Referral code must be a valid 12-character alphanumeric string' }),
                ])
            );
        });

        it('should return a 403 error if the token is expired', async () => {
            const expiredToken = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'existinguser@example.com', referralCode });
            await seedToken(expiredToken, 'INVITE', 'newinvitee@example.com', -10);

            const res = await request(server)
                .get('/api/v1/referrals/invite/confirm')
                .query({ token: expiredToken, referralCode });

                expect(res.status).toBe(403);
            expect(res.body.error.message).toBe('Token expired');
        });

        it('should return a 403 error if the token has already been used', async () => {
            const usedToken = generateToken();
            const referralCode = generateReferralCode();

            await seedUser({ email: 'existinguser@example.com', referralCode });
            await seedToken(usedToken, 'INVITE', 'newinvitee@example.com', 60, true);

            const res = await request(server)
                .get('/api/v1/referrals/invite/confirm')
                .query({ token: usedToken, referralCode });

                expect(res.status).toBe(403);
            expect(res.body.error.message).toBe('Token already used');
        });

        it('should return a 400 error if the referral code is not found', async () => {
            const token = generateToken();

            await seedToken(token, 'INVITE', 'newinvitee@example.com');

            const res = await request(server)
                .get('/api/v1/referrals/invite/confirm')
                .query({ token, referralCode: generateReferralCode() });

                expect(res.status).toBe(400);
            expect(res.body.error.message).toBe('Invalid referral code');
        });
    });
});
