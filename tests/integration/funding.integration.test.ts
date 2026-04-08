import request from 'supertest';

import server from '../../src/server';
import {
    seedUser,
    seedPendingPayPalTransaction,
    seedCompletedPayPalTransaction,
} from '../helpers/db-utils';import { generateToken } from '../helpers/generate-token-util';
import { generateReferralCode } from '../../src/common/utils/generate-referral-code';

jest.mock('@sendgrid/mail', () => ({
    ...jest.requireActual('@sendgrid/mail'),
    setApiKey: jest.fn(),
    send: jest.fn().mockResolvedValue({}),
}));

jest.mock('../../src/integrations/stripe-client', () => ({
    StripeClient: {
        createPaymentIntent: jest.fn().mockResolvedValue({
            id: 'pi_test_123',
            client_secret: 'secret_123',
        }),
        constructWebhookEvent: jest.fn().mockReturnValue({
            type: 'dummy_event',
            data: { object: {} },
        }),
    },
}));

jest.mock('../../src/integrations/paypal-client', () => ({
    PayPalClient: {
        captureOrder: jest.fn().mockResolvedValue({ status: 'COMPLETED' }),
    },
}));

describe('funding', () => {
    describe('POST /start', () => {
        it('should start a funding transaction for a valid user and amount', async () => {
            const token = generateToken();

            await seedUser({ email: 'user@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/funding/start')
                .set('Authorization', `Bearer ${token}`)
                .send({ amountCents: 2500 });

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Funding started successfully');
            expect(res.body).toHaveProperty('clientSecret');
        });

        it('should return 400 if amount is below minimum', async () => {
            const token = generateToken();

            await seedUser({ email: 'user@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/funding/start')
                .set('Authorization', `Bearer ${token}`)
                .send({ amountCents: 999 });

            expect(res.status).toBe(400);
        });

        it('should return 400 if amountCents is missing', async () => {
            const token = generateToken();

            await seedUser({ email: 'user@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .post('/api/v1/funding/start')
                .set('Authorization', `Bearer ${token}`)
                .send({});

            expect(res.status).toBe(400);
        });

        it('should return 401 if user is not authenticated', async () => {
            const res = await request(server)
                .post('/api/v1/funding/start')
                .send({ amountCents: 2500 });

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });
    });

    describe('POST /webhooks/stripe', () => {
        it('should handle Stripe webhook events with missing signature', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/stripe')
                .send({});

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle Stripe \'payment_intent.succeeded\' webhook events', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/stripe')
                .set('Stripe-Signature', 'mocked-sig')
                .send({ type: 'payment_intent.succeeded' });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle Stripe \'payment_intent.payment_failed\' webhook events', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/stripe')
                .set('Stripe-Signature', 'mocked-sig')
                .send({ type: 'payment_intent.payment_failed' });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle Stripe \'charge.refunded\' webhook events', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/stripe')
                .set('Stripe-Signature', 'mocked-sig')
                .send({ type: 'charge.refunded' });
            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle Stripe webhook events with unknown type', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/stripe')
                .set('Stripe-Signature', 'mocked-sig')
                .send({ type: 'unknown_event' });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle Stripe webhook events with malformed request body', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/stripe')
                .set('Stripe-Signature', 'mocked-sig')
                .send('malformed body');

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });
    });

    describe('POST /webhooks/paypal', () => {
        it('should handle PayPal webhook events with empty body', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/paypal')
                .send({});

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle PayPal PAYMENT.CAPTURE.COMPLETED events', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/paypal')
                .send({
                    event_type: 'PAYMENT.CAPTURE.COMPLETED',
                    resource: {
                        supplementary_data: { related_ids: { order_id: 'ORDER-123' } },
                        payer: { email_address: 'payer@example.com' },
                    },
                });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle PayPal PAYMENT.CAPTURE.DENIED events', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/paypal')
                .send({
                    event_type: 'PAYMENT.CAPTURE.DENIED',
                    resource: {
                        supplementary_data: { related_ids: { order_id: 'ORDER-456' } },
                    },
                });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle PayPal PAYMENT.CAPTURE.REFUNDED events', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/paypal')
                .send({
                    event_type: 'PAYMENT.CAPTURE.REFUNDED',
                    resource: {
                        supplementary_data: { related_ids: { order_id: 'ORDER-789' } },
                    },
                });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle PayPal webhook events with unknown type', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/paypal')
                .send({
                    event_type: 'UNKNOWN.EVENT',
                    resource: {},
                });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });

        it('should handle PayPal webhook events with malformed request body', async () => {
            const res = await request(server)
                .post('/api/v1/funding/webhooks/paypal')
                .set('Content-Type', 'text/plain')
                .send('malformed body');

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ received: true });
        });
    });

    describe('POST /api/v1/funding/paypal/capture', () => {
        it('should capture a PayPal order and return 200 with success payload', async () => {
            const user = await seedUser({ email: 'existinguser@example.com', referralCode: generateReferralCode() });

            await seedPendingPayPalTransaction(user, 'ORDER-123', 4200);

            const res = await request(server)
                .post('/api/v1/funding/paypal/capture')
                .send({ orderId: 'ORDER-123' });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ message: 'PayPal order captured successfully' });
        });

        it('should no-op and return 200 when order already processed (not pending)', async () => {
            const user = await seedUser({ email: 'existinguser@example.com', referralCode: generateReferralCode() });

            await seedCompletedPayPalTransaction(user, 'ORDER-123', 2500);

            const res = await request(server)
                .post('/api/v1/funding/paypal/capture')
                .send({ orderId: 'ORDER-123' });

            expect(res.status).toBe(200);
            expect(res.body).toEqual({ message: 'PayPal order captured successfully' });
        });

        it('should return 400 when orderId is missing', async () => {
            const res = await request(server)
                .post('/api/v1/funding/paypal/capture')
                .send({});

            expect(res.status).toBe(400);
        });
    });

    describe('GET /summary', () => {
        it('should retrieve funding summary for a valid user', async () => {
            const token = generateToken();

            await seedUser({ email: 'user@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/funding/summary')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Funding summary retrieved successfully');
            expect(res.body).toHaveProperty('funded');
            expect(res.body).toHaveProperty('totalFundedCents');
        });

        it('should return 401 if user is not authenticated', async () => {
            const res = await request(server).get('/api/v1/funding/summary');

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });
    });

    describe('GET /transactions', () => {
        it('should retrieve a paginated list of funding transactions', async () => {
            const token = generateToken();
            await seedUser({ email: 'user@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');
    
            const res = await request(server)
                .get('/api/v1/funding/transactions?page=1&limit=10')
                .set('Authorization', `Bearer ${token}`);
    
            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Funding transactions retrieved successfully');
            expect(res.body.transactions).toEqual(
                expect.objectContaining({
                    data: expect.any(Array),
                    pagination: expect.objectContaining({
                        page: 1,
                        limit: 10,
                        total: expect.any(Number),
                        totalPages: expect.any(Number),
                        hasMore: expect.any(Boolean),
                    }),
                })
            );
        });
    
        it('should use default pagination if query params are not provided', async () => {
            const token = generateToken();
            await seedUser({ email: 'user2@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');
    
            const res = await request(server)
                .get('/api/v1/funding/transactions')
                .set('Authorization', `Bearer ${token}`);
    
            expect(res.status).toBe(200);
            expect(res.body.transactions.pagination.page).toBe(1);
            expect(res.body.transactions.pagination.limit).toBe(10);
        });
    
        it('should return 401 if user is not authenticated', async () => {
            const res = await request(server).get('/api/v1/funding/transactions');
    
            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });
    });

    describe('GET /funding/activity', () => {
        it('should retrieve a cursor-paginated funding activity list', async () => {
            const token = generateToken();
            await seedUser({ email: 'user@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/funding/activity?limit=10')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Funding activity retrieved successfully');
            expect(res.body.data).toEqual(expect.any(Array));
            expect(res.body.pageInfo).toEqual(
                expect.objectContaining({
                    hasMore: expect.any(Boolean),
                })
            );
        });

        it('should use default limit if query param is not provided', async () => {
            const token = generateToken();
            await seedUser({ email: 'user2@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/funding/activity')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.data).toEqual(expect.any(Array));
            expect(res.body.pageInfo).toEqual(
                expect.objectContaining({
                    hasMore: expect.any(Boolean),
                })
            );
        });

        it('should return an empty list if no funding activity exists', async () => {
            const token = generateToken();
            await seedUser({ email: 'noactivity@example.com', referralCode: generateReferralCode() }, token, 'ACCESS');

            const res = await request(server)
                .get('/api/v1/funding/activity')
                .set('Authorization', `Bearer ${token}`);

            expect(res.status).toBe(200);
            expect(res.body.data).toEqual([]);
            expect(res.body.pageInfo).toEqual({ hasMore: false });
            expect(res.body.pageInfo.nextCursor).toBeUndefined();
        });

        it('should return 401 if user is not authenticated', async () => {
            const res = await request(server).get('/api/v1/funding/activity');

            expect(res.status).toBe(401);
            expect(res.body.error).toBe('Unauthorized');
        });
    });

    describe('GET /tiers', () => {
        it('should retrieve all funding tiers', async () => {
            const res = await request(server).get('/api/v1/funding/tiers');

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Funding tiers retrieved successfully');
            expect(res.body.tiers).toEqual(expect.any(Array));
        });
    });
});
