import axios, { AxiosInstance } from 'axios';
import config from '../config/config';
import logger from '../common/logger';

export class PayPalClient {
    private static instance: AxiosInstance | null = null;

    /**
     * Obtains a PayPal access token using client credentials.
     *
     * @returns The access token string.
     *
     * @throws Error if the authentication fails.
     */
    private static async getAccessToken(): Promise<string> {
        const auth = Buffer.from(`${config.PAYPAL.CLIENT_ID}:${config.PAYPAL.CLIENT_SECRET}`).toString('base64');

        try {
            const response = await axios.post(
                `${config.PAYPAL.API_BASE_URL}/v1/oauth2/token`,
                'grant_type=client_credentials',
                {
                    headers: {
                        Authorization: `Basic ${auth}`,
                        'Content-Type': 'application/x-www-form-urlencoded',
                    },
                }
            );

            return response.data.access_token;
        } catch (error) {
            logger.error(`Failed to obtain PayPal access token: ${error}`);
            throw new Error('PayPal authentication failed');
        }
    }

    /**
     * Creates a PayPal order for funding.
     *
     * @param amountCents - The amount in cents to fund.
     *
     * @returns An object containing the order ID and approval URL.
     *
     * @throws Error if the order creation fails.
     */
    public static async getClient(): Promise<AxiosInstance> {
        if (!this.instance) {
            const accessToken = await this.getAccessToken();

            this.instance = axios.create({
                baseURL: config.PAYPAL.API_BASE_URL,
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
            });
        }

        return this.instance;
    }

    /**
     * Resets the PayPal client instance, forcing a new access token retrieval on next use.
     * 
     * @returns void
     */
    public static async resetClient(): Promise<void> {
        this.instance = null;
    }

    /**
     * Creates a PayPal order for funding.
     *
     * @param amountCents - The amount in cents to fund.
     *
     * @returns An object containing the order ID and approval URL.
     *
     * @throws Error if the order creation fails.
     */
    public static async createOrder(amountCents: number): Promise<{ orderId: string; approvalUrl: string }> {
        const accessToken = await this.getAccessToken();

        const response = await axios.post(
            `${config.PAYPAL.API_BASE_URL}/v2/checkout/orders`,
            {
                intent: 'CAPTURE',
                purchase_units: [
                    {
                        amount: {
                            currency_code: 'USD',
                            value: (amountCents / 100).toFixed(2),
                        },
                    },
                ],
                application_context: {
                    brand_name: 'Populemetry',
                    user_action: 'PAY_NOW',
                    return_url: config.PAYPAL.RETURN_URL,
                    cancel_url: config.PAYPAL.CANCEL_URL,
                },
            },
            {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
            }
        );

        const order = response.data;
        const approvalUrl = order?.links?.find((link: any) => link.rel === 'approve')?.href;

        if (!order?.id || !approvalUrl) {
            throw new Error('PayPal order creation failed: Missing order ID or approval URL');
        }

        return {
            orderId: order.id,
            approvalUrl,
        };
    }

    /**
     * Captures a PayPal order by its ID.
     *
     * @param orderId - The PayPal order ID to capture.
     *
     * @returns The captured order details.
     *
     * @throws Error if the capture fails.
     */
    public static async captureOrder(orderId: string): Promise<any> {
        const accessToken = await this.getAccessToken();

        const response = await axios.post(
            `${config.PAYPAL.API_BASE_URL}/v2/checkout/orders/${orderId}/capture`,
            {},
            {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
            }
        );

        return response.data;
    }

    /**
     * Retrieves details of a PayPal order.
     * 
     * @param orderId - The Order ID.
     * @returns The order details.
     */
    public static async getOrderDetails(orderId: string): Promise<any> {
        const accessToken = await this.getAccessToken();

        try {
            const response = await axios.get(
                `${config.PAYPAL.API_BASE_URL}/v2/checkout/orders/${orderId}`,
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        'Content-Type': 'application/json',
                    },
                }
            );

            return response.data;
        } catch (error) {
            logger.error(`Failed to get PayPal order details for order ${orderId}:`, error);
            throw error instanceof Error ? error : new Error('Failed to get PayPal order details');
        }
    }

    /**
     * Refunds a captured payment.
     * 
     * @param captureId - The Capture ID to refund.
     * @returns The refund details.
     */
    public static async refundPayment(captureId: string): Promise<any> {
        const accessToken = await this.getAccessToken();

        try {
            const response = await axios.post(
                `${config.PAYPAL.API_BASE_URL}/v2/payments/captures/${captureId}/refund`,
                {},
                {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                        'Content-Type': 'application/json',
                    },
                }
            );

            return response.data;
        } catch (error) {
            logger.error(`Failed to refund PayPal capture ${captureId}:`, error);
            throw error instanceof Error ? error : new Error('Failed to refund PayPal payment');
        }
    }
}
