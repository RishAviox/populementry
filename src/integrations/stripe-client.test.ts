import { StripeClient } from './stripe-client';

describe('StripeClient', () => {
    afterEach(() => {
        jest.restoreAllMocks();
        jest.clearAllMocks();
    });

    describe('createPaymentIntent', () => {
        it('should create a payment intent with amount and metadata', async () => {
            const fakeStripe = {
                paymentIntents: { create: jest.fn() },
                webhooks: { constructEvent: jest.fn() },
            } as any;

            jest.spyOn(StripeClient, 'getStripe').mockReturnValue(fakeStripe);

            const pi = { id: 'pi_123', client_secret: 'sec_123' };

            fakeStripe.paymentIntents.create.mockResolvedValue(pi);

            const out = await StripeClient.createPaymentIntent(2500, { userId: 'u1', email: 'a@b.com' });

            expect(fakeStripe.paymentIntents.create).toHaveBeenCalledWith({
                amount: 2500,
                currency: 'usd',
                metadata: { userId: 'u1', email: 'a@b.com' },
            });
            expect(out).toBe(pi);
        });

        it('should throw an error when an unknown error occurs', async () => {
            const fakeStripe = {
                paymentIntents: { create: jest.fn().mockRejectedValue('Unknown error') },
                webhooks: { constructEvent: jest.fn() },
            } as any;

            jest.spyOn(StripeClient, 'getStripe').mockReturnValue(fakeStripe);

            await expect(StripeClient.createPaymentIntent(1000)).rejects.toThrow('Failed to create PaymentIntent');
        });

        it('should rethrow underlying Error from Stripe', async () => {
            const fakeStripe = {
                paymentIntents: { create: jest.fn().mockRejectedValue(new Error('Stripe down')) },
                webhooks: { constructEvent: jest.fn() },
            } as any;

            jest.spyOn(StripeClient, 'getStripe').mockReturnValue(fakeStripe);

            await expect(StripeClient.createPaymentIntent(1500)).rejects.toThrow('Stripe down');
        });
    });

    describe('constructWebhookEvent', () => {
        it('should construct event with payload, signature, and secret', () => {
            const fakeStripe = {
                paymentIntents: { create: jest.fn() },
                webhooks: { constructEvent: jest.fn() },
            } as any;

            jest.spyOn(StripeClient, 'getStripe').mockReturnValue(fakeStripe);

            const evt = { id: 'evt_1' } as any;

            fakeStripe.webhooks.constructEvent.mockReturnValue(evt);

            const payload = Buffer.from('{}');
            const out = StripeClient.constructWebhookEvent(payload, 'sig_123');

            expect(fakeStripe.webhooks.constructEvent).toHaveBeenCalledWith(
                payload,
                'sig_123',
                expect.any(String)
            );
            expect(out).toBe(evt);
        });

        it('should throw an error when an unknown error occurs', () => {
            const fakeStripe = {
                paymentIntents: { create: jest.fn() },
                webhooks: { constructEvent: jest.fn().mockImplementation(() => { throw 'Unkown error'; }) },
            } as any;

            jest.spyOn(StripeClient, 'getStripe').mockReturnValue(fakeStripe);

            expect(() => StripeClient.constructWebhookEvent(Buffer.from('{}'), 'sig')).toThrow('Invalid webhook signature');
        });

        it('should rethrow underlying Error from Stripe', () => {
            const fakeStripe = {
                paymentIntents: { create: jest.fn() },
                webhooks: { constructEvent: jest.fn().mockImplementation(() => { throw new Error('bad sig'); }) },
            } as any;

            jest.spyOn(StripeClient, 'getStripe').mockReturnValue(fakeStripe);

            expect(() => StripeClient.constructWebhookEvent(Buffer.from('{}'), 'sig')).toThrow('bad sig');
        });
    });
});
