import request from 'supertest';

import server from '../../src/server';
import { generateToken } from '../helpers/generate-token-util';
import { generateReferralCode } from '../../src/common/utils/generate-referral-code';
import { seedUser, seedToken } from '../helpers/db-utils';

describe('auth', () => {
    describe('POST /auth/request-link', () => {
        it('should send a magic link to a confirmed user', async () => {
            const email = 'confirmed@example.com';
            await seedUser({ email, confirmed: true, referralCode: generateReferralCode() });

            const res = await request(server)
                .post('/api/v1/auth/request-link')
                .send({ email });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Magic link email sent successfully');
            expect(res.body.result).toEqual(expect.any(Object));
        });

        it('should return 400 if email is invalid', async () => {
            const res = await request(server)
                .post('/api/v1/auth/request-link')
                .send({ email: 'invalid-email' });

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Email must be a valid email address' }),
                ])
            );
        });

        it('should return 404 if user does not exist or is not confirmed', async () => {
            const email = 'unconfirmed@example.com';
            await seedUser({ email, confirmed: false, referralCode: generateReferralCode() });

            const res = await request(server)
                .post('/api/v1/auth/request-link')
                .send({ email });

            expect(res.status).toBe(404);
            expect(res.body.error.message).toBe('User not found or not confirmed');
        });
    });

    describe('POST /auth/verify', () => {
        it('should verify token and set cookie', async () => {
            const email = 'verified@example.com';
            const token = generateToken();
            await seedUser({ email, confirmed: true, referralCode: generateReferralCode() });
            await seedToken(token, 'ACCESS', email);

            const res = await request(server)
                .post('/api/v1/auth/verify')
                .send({ token });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Login successful');
            expect(res.headers['set-cookie']).toEqual(
                expect.arrayContaining([
                    expect.stringContaining('access_token='),
                ])
            );
        });

        it('should return 400 if token is missing or invalid format', async () => {
            const res = await request(server)
                .post('/api/v1/auth/verify')
                .send({ token: 'invalid' });

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Token must be a valid 64-character string' }),
                ])
            );
        });

        it('should return 403 if token is expired', async () => {
            const token = generateToken();
            const email = 'expired@example.com';
            await seedUser({ email, confirmed: true, referralCode: generateReferralCode() });
            await seedToken(token, 'ACCESS', email, -10); // expired

            const res = await request(server)
                .post('/api/v1/auth/verify')
                .send({ token });

            expect(res.status).toBe(403);
            expect(res.body.error.message).toBe('Token expired');
        });

        it('should return 403 if token is already used', async () => {
            const token = generateToken();
            const email = 'used@example.com';
            await seedUser({ email, confirmed: true, referralCode: generateReferralCode() });
            await seedToken(token, 'ACCESS', email, 60, true); // used

            const res = await request(server)
                .post('/api/v1/auth/verify')
                .send({ token });

            expect(res.status).toBe(403);
            expect(res.body.error.message).toBe('Token already used');
        });
    });
});
