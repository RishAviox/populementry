import request from 'supertest';

import server from '../../src/server';
import { seedUser, seedToken} from '../helpers/db-utils';
import { generateReferralCode } from '../../src/common/utils/generate-referral-code';
import { generateToken } from '../helpers/generate-token-util';

jest.mock('@sendgrid/mail', () => ({
    ...jest.requireActual('@sendgrid/mail'),
    setApiKey: jest.fn(),
    send: jest.fn().mockResolvedValue({})
}));

describe('users', () => {
    describe('POST /register', () => {
        it('should successfully register a new user without a referral code', async () => {
            const res = await request(server)
                .post('/api/v1/users/register')
                .send({ email: 'newuser@example.com' });

            expect(res.status).toBe(201);
            expect(res.body.message).toBe('User registered successfully');
        });

        it('should successfully register a new user with a valid referral code', async () => {
            const referrerEmail = 'referrer@example.com';
            const referrerCode = generateReferralCode();

            await seedUser({ email: referrerEmail, referralCode: referrerCode });

            const res = await request(server)
                .post('/api/v1/users/register')
                .send({ email: 'referred@example.com', referralCode: referrerCode });

            expect(res.status).toBe(201);
            expect(res.body.message).toBe('User registered successfully with referral');
        });

        it('should return a 409 error if the user already exists', async () => {
            const email = 'existinguser@example.com';

            await seedUser({ email, referralCode: generateReferralCode() });

            const res = await request(server)
                .post('/api/v1/users/register')
                .send({ email });

            expect(res.status).toBe(409);
            expect(res.body.error.message).toBe('User already exists');
        });

        it('should return a 400 error if the email is invalid', async () => {
            const res = await request(server)
                .post('/api/v1/users/register')
                .send({ email: 'invalid-email' });

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Email must be a valid email address' }),
                ])
            );
        });

        it('should return a 400 error if the referral code is invalid', async () => {
            const res = await request(server)
                .post('/api/v1/users/register')
                .send({ email: 'validuser@example.com', referralCode: 'invalid-ref' });

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Referral code must be a valid 12-character alphanumeric string' }),
                ])
            );
        });

        it('should return a 400 error if the referral code does not exist', async () => {
            const invalidReferralCode = generateReferralCode();

            const res = await request(server)
                .post('/api/v1/users/register')
                .send({ email: 'newuser@example.com', referralCode: invalidReferralCode });

            expect(res.status).toBe(400);
            expect(res.body.error.message).toBe('Invalid referral code');
        });
    });

    describe('GET /register/confirm', () => {
        it('should successfully confirm a valid email', async () => {
            const token = generateToken();
            const email = 'newuser@example.com';

            await seedUser({ email, referralCode: generateReferralCode() });
            await seedToken(token, 'CONFIRMATION', email);

            const res = await request(server)
                .get('/api/v1/users/register/confirm')
                .query({ token });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Email confirmed successfully');
        });

        it('should return a 400 error for an invalid token format', async () => {
            const res = await request(server)
                .get('/api/v1/users/register/confirm')
                .query({ token: 'invalid-token' });

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Token must be a valid 64-character string' }),
                ])
            );
        });

        it('should return a 400 error for an invalid referral code format', async () => {
            const token = generateToken();

            const res = await request(server)
                .get('/api/v1/users/register/confirm')
                .query({ token, referralCode: 'short' });

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Referral code must be a valid 12-character alphanumeric string' }),
                ])
            );
        });

        it('should return a 400 error when the token is not found', async () => {
            const res = await request(server)
                .get('/api/v1/users/register/confirm')
                .query({ token: generateToken() });

            expect(res.status).toBe(400);
            expect(res.body.error.message).toBe('Invalid token');
        });

        it('should return a 409 error if the email is already confirmed', async () => {
            const token = generateToken();
            const email = 'existinguser@example.com';

            await seedUser({ email, referralCode: generateReferralCode(), confirmed: true });
            await seedToken(token, 'CONFIRMATION', email);

            const res = await request(server)
                .get('/api/v1/users/register/confirm')
                .query({ token });

            expect(res.status).toBe(409);
            expect(res.body.error.message).toBe('Email has already been confirmed');
        });

        it('should successfully confirm email and create a referral if referrer exists', async () => {
            const token = generateToken();
            const referrerEmail = 'referrer@example.com';
            const inviteeEmail = 'invitee@example.com';
            const referrerCode = generateReferralCode();

            await seedUser({ email: referrerEmail, referralCode: referrerCode });
            await seedUser({ email: inviteeEmail, referralCode: generateReferralCode(), confirmed: false });
            await seedToken(token, 'CONFIRMATION', inviteeEmail);

            const res = await request(server)
                .get('/api/v1/users/register/confirm')
                .query({ token, referralCode: referrerCode });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Email confirmed successfully');
        });

        it('should return a 400 error if the referral code is invalid', async () => {
            const token = generateToken();
            const email = 'invitee@example.com';
            const invalidReferralCode = generateReferralCode();

            await seedUser({ email, referralCode: generateReferralCode(), confirmed: false });
            await seedToken(token, 'CONFIRMATION', email);

            const res = await request(server)
                .get('/api/v1/users/register/confirm')
                .query({ token, referralCode: invalidReferralCode });

            expect(res.status).toBe(400);
            expect(res.body.error.message).toBe('Invalid referral code');
        });
    });

    describe('POST /register/confirm/resend', () => {
        it('should successfully resend a confirmation email', async () => {
            const email = 'user@example.com';
            const token = generateToken();

            await seedUser({ email, referralCode: generateReferralCode(), confirmed: false });
            await seedToken(token, 'CONFIRMATION', email);

            const res = await request(server)
                .post('/api/v1/users/register/confirm/resend')
                .send({ email });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Confirmation email resent successfully');
        });

        it('should return a 404 error if the user does not exist', async () => {
            const res = await request(server)
                .post('/api/v1/users/register/confirm/resend')
                .send({ email: 'nonexistent@example.com' });

            expect(res.status).toBe(404);
            expect(res.body.error.message).toBe('User not found');
        });

        it('should return a 400 error if the email is invalid', async () => {
            const res = await request(server)
                .post('/api/v1/users/register/confirm/resend')
                .send({ email: 'invalid-email' });

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'Email must be a valid email address' }),
                ])
            );
        });

        it('should return a 409 error if the email is already confirmed', async () => {
            const email = 'confirmeduser@example.com';

            await seedUser({ email, referralCode: generateReferralCode(), confirmed: true });

            const res = await request(server)
                .post('/api/v1/users/register/confirm/resend')
                .send({ email });

            expect(res.status).toBe(409);
            expect(res.body.error.message).toBe('Email has already been confirmed');
        });
    });

    describe('POST /update-names', () => {
        it('should successfully update the names for an existing user', async () => {
            const token = generateToken();
            const FNAME = 'Bruce';
            const LNAME = 'Wayne';

            await seedUser({ email: 'existinguser@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/users/update-names')
                .set('Authorization', `Bearer ${token}`)
                .send({ FNAME, LNAME });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('User names updated successfully');
        });

        it('should return a 401 error if the user is not authenticated', async () => {
            const res = await request(server)
                .post('/api/v1/users/update-names')
                .send({ FNAME: 'Bruce', LNAME: 'Wayne' });

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });

        it('should return a 400 if the firstname or lastname is not provided', async () => {
            const token = generateToken();

            await seedUser({ email: 'existinguser@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/users/update-names')
                .set('Authorization', `Bearer ${token}`)

            expect(res.status).toBe(400);
            expect(res.body.errors).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ msg: 'First name is required' }),
                    expect.objectContaining({ msg: 'Last name is required' }),
                ])
            );
        });
    });

    describe('POST /update-referral-code', () => {
        it('should successfully reset the referral code for an existing user', async () => {
            const token = generateToken();

            await seedUser({ email: 'existinguser@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/users/update-referral-code')
                .set('Authorization', `Bearer ${token}`)

                expect(res.status).toBe(200);
            expect(res.body.message).toBe('Referral code reset successfully');
        });

        it('should return a 401 error if the user is not authenticated', async () => {
            const res = await request(server)
                .post('/api/v1/users/update-referral-code')

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });
    });

    describe('POST /resend-referral-link', () => {
        it('should successfully resend a referral link to an existing user', async () => {
            const token = generateToken();

            await seedUser({ email: 'existinguser@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/users/resend-referral-link')
                .set('Authorization', `Bearer ${token}`)

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Referral link email resent successfully');
        });

        it('should return a 401 error if the user is not authenticated', async () => {
            const res = await request(server)
                .post('/api/v1/users/resend-referral-link')

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });
    });
});
