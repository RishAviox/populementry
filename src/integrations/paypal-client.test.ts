import axios from 'axios';
import { PayPalClient } from './paypal-client';

jest.mock('axios');

describe('PayPalClient', () => {
    const mockedAxios = axios as jest.Mocked<typeof axios>;

    beforeEach(async () => {
        jest.clearAllMocks();
        jest.resetAllMocks();
        await PayPalClient.resetClient();
    });

    afterAll(() => {
        jest.restoreAllMocks();
    });

    describe('getClient', () => {
        it('should create a new axios instance with Bearer token headers on first call', async () => {
            mockedAxios.post.mockResolvedValueOnce({ data: { access_token: 'access-token-123' } } as any);

            const fakeInstance = { defaults: { baseURL: '', headers: {} } } as any;

            mockedAxios.create.mockReturnValueOnce(fakeInstance);

            const client = await PayPalClient.getClient();

            expect(mockedAxios.post).toHaveBeenCalledWith(
                expect.stringContaining('/v1/oauth2/token'),
                'grant_type=client_credentials',
                expect.objectContaining({
                    headers: expect.objectContaining({
                        Authorization: expect.stringMatching(/^Basic /),
                        'Content-Type': 'application/x-www-form-urlencoded',
                    }),
                })
            );

            expect(mockedAxios.create).toHaveBeenCalledWith({
                baseURL: expect.stringContaining('paypal'),
                headers: {
                    Authorization: 'Bearer access-token-123',
                    'Content-Type': 'application/json',
                },
            });
            expect(client).toBe(fakeInstance);
        });

        it('should return the cached instance on subsequent calls', async () => {
            mockedAxios.post.mockResolvedValueOnce({ data: { access_token: 'access-token-123' } } as any);

            const fakeInstance = { defaults: { baseURL: '', headers: {} } } as any;

            mockedAxios.create.mockReturnValueOnce(fakeInstance);

            const first = await PayPalClient.getClient();
            const second = await PayPalClient.getClient();

            expect(first).toBe(fakeInstance);
            expect(second).toBe(fakeInstance);
            expect(mockedAxios.post).toHaveBeenCalledTimes(1);
            expect(mockedAxios.create).toHaveBeenCalledTimes(1);
        });

        it('should clear the cache and forces a new token + instance next time', async () => {
            mockedAxios.post.mockResolvedValueOnce({ data: { access_token: 'token-1' } } as any);

            const instance1 = { id: 'inst1' } as any;

            mockedAxios.create.mockReturnValueOnce(instance1);
            await PayPalClient.getClient();

            await PayPalClient.resetClient();

            mockedAxios.post.mockResolvedValueOnce({ data: { access_token: 'token-2' } } as any);

            const instance2 = { id: 'inst2' } as any;

            mockedAxios.create.mockReturnValueOnce(instance2);

            const client2 = await PayPalClient.getClient();

            expect(mockedAxios.post).toHaveBeenCalledTimes(2);
            expect(mockedAxios.create).toHaveBeenCalledTimes(2);
            expect(client2).toBe(instance2);
        });
    });

    describe('createOrder', () => {
        it('should create an order and returns orderId and approvalUrl', async () => {
            mockedAxios.post.mockResolvedValueOnce({ data: { access_token: 'token-xyz' } } as any);

            mockedAxios.post.mockResolvedValueOnce({
                data: {
                    id: 'ORDER-123',
                    links: [
                        { rel: 'self', href: 'x' },
                        { rel: 'approve', href: 'https://paypal.test/checkoutnow?token=ORDER-123' },
                    ],
                },
            } as any);

            const result = await PayPalClient.createOrder(2599);

            expect(mockedAxios.post).toHaveBeenNthCalledWith(
                2,
                expect.stringContaining('/v2/checkout/orders'),
                expect.objectContaining({
                    purchase_units: [expect.objectContaining({ amount: expect.any(Object) })],
                }),
                expect.objectContaining({
                    headers: expect.objectContaining({
                        Authorization: 'Bearer token-xyz',
                    }),
                })
            );

            expect(result).toEqual({
                orderId: 'ORDER-123',
                approvalUrl: 'https://paypal.test/checkoutnow?token=ORDER-123',
            });
        });

        it('should throw if PayPal response lacks order id', async () => {
            mockedAxios.post.mockResolvedValueOnce({ data: { access_token: 'token-xyz' } } as any);
            mockedAxios.post.mockResolvedValueOnce({ data: { links: [{ rel: 'approve', href: 'https://paypal.com/approve/123' }] } } as any);

            await expect(PayPalClient.createOrder(1000)).rejects.toThrow('PayPal order creation failed: Missing order ID or approval URL');
        });

        it('should throw if PayPal response lacks approval link', async () => {
            mockedAxios.post.mockResolvedValueOnce({ data: { access_token: 'token-xyz' } } as any);
            mockedAxios.post.mockResolvedValueOnce({ data: { id: 'ORDER-123', links: [{ rel: 'self', href: 'https://paypal.com/self/123' }] } } as any);

            await expect(PayPalClient.createOrder(1000)).rejects.toThrow('PayPal order creation failed: Missing order ID or approval URL');
        });

        it('should throw auth failures from getAccessToken', async () => {
            mockedAxios.post.mockRejectedValueOnce(new Error('401 Unauthorized'));

            await expect(PayPalClient.createOrder(1000)).rejects.toThrow('PayPal authentication failed');

            expect(mockedAxios.post).toHaveBeenCalledTimes(1);
        });
    });

    describe('captureOrder', () => {
        it('should capture an order and returns response data', async () => {
            mockedAxios.post.mockResolvedValueOnce({ data: { access_token: 'token-cap' } } as any);
            mockedAxios.post.mockResolvedValueOnce({ data: { status: 'COMPLETED', id: 'ORDER-999' } } as any);

            const result = await PayPalClient.captureOrder('ORDER-999');

            expect(mockedAxios.post).toHaveBeenNthCalledWith(
                2,
                expect.stringContaining('/ORDER-999/capture'),
                {},
                expect.objectContaining({
                    headers: expect.objectContaining({
                        Authorization: 'Bearer token-cap',
                    }),
                })
            );

            expect(result).toEqual({ status: 'COMPLETED', id: 'ORDER-999' });
        });

        it('should throw auth failures from getAccessToken', async () => {
            mockedAxios.post.mockRejectedValueOnce(new Error('401 Unauthorized'));

            await expect(PayPalClient.captureOrder('ORDER-1')).rejects.toThrow('PayPal authentication failed');

            expect(mockedAxios.post).toHaveBeenCalledTimes(1);
        });
    });
});
