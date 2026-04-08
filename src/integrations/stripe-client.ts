import Stripe from 'stripe';

import config from '../config/config';
import logger from '../common/logger';

export class StripeClient {
    private static _stripe: Stripe | null = null;

    /**
     * Returns the singleton Stripe instance.
     * 
     * @returns The Stripe instance.
     */
    static getStripe(): Stripe {
        if (!this._stripe) {
            const apiKey = config.STRIPE.API_KEY?.trim();
            if (!apiKey) {
                throw new Error('STRIPE_API_KEY is not configured');
            }
            // Use default API version - Stripe SDK will use the latest compatible version
            this._stripe = new Stripe(apiKey);
        }

        return this._stripe;
    }
    /**
     * Creates a Stripe PaymentIntent for funding.
     *
     * @param amountCents - The amount in cents to fund.
     * @param metadata - Additional metadata for the PaymentIntent.
     *
     * @returns The created PaymentIntent.
     *
     * @throws Error if the PaymentIntent creation fails.
     */
    static async createPaymentIntent(amountCents: number, metadata: Record<string, any> = {}): Promise<Stripe.PaymentIntent> {
        try {
            return await this.getStripe().paymentIntents.create({
                amount: amountCents,
                currency: 'usd',
                metadata,
            });
        } catch (error) {
            logger.error('Error creating Stripe PaymentIntent:', error);
            throw error instanceof Error ? error : new Error('Failed to create PaymentIntent');
        }
    }

    /**
     * Creates a Stripe Checkout Session for hosted checkout.
     *
     * @param amountCents - The amount in cents to fund.
     * @param successUrl - URL to redirect to after successful payment.
     * @param cancelUrl - URL to redirect to if payment is cancelled.
     * @param metadata - Additional metadata for the session.
     *
     * @returns The created Checkout Session with URL.
     *
     * @throws Error if the Checkout Session creation fails.
     */
    static async createCheckoutSession(
        amountCents: number,
        successUrl: string,
        cancelUrl: string,
        metadata: Record<string, any> = {}
    ): Promise<Stripe.Checkout.Session> {
        try {
            return await this.getStripe().checkout.sessions.create({
                payment_method_types: ['card'],
                line_items: [
                    {
                        price_data: {
                            currency: 'usd',
                            product_data: {
                                name: 'Populemetry Funding',
                            },
                            unit_amount: amountCents,
                        },
                        quantity: 1,
                    },
                ],
                mode: 'payment',
                success_url: successUrl,
                cancel_url: cancelUrl,
                metadata,
            });
        } catch (error: any) {
            const errorMessage = error?.message || 'Unknown error';
            const errorType = error?.type || 'Unknown';
            const errorCode = error?.code || 'N/A';
            const statusCode = error?.statusCode || error?.raw?.statusCode || 'N/A';

            logger.error(`Failed to create Stripe Checkout Session (Type: ${errorType}, Code: ${errorCode}, Status: ${statusCode}): ${errorMessage}`, {
                error: {
                    type: errorType,
                    code: errorCode,
                    message: errorMessage,
                    statusCode: statusCode,
                    raw: error?.raw,
                },
                amountCents,
            });

            if (error instanceof Error) {
                throw error;
            }
            throw new Error(`Failed to create Checkout Session: ${errorMessage}`);
        }
    }

    /**
     * Constructs a Stripe webhook event from the request payload and signature.
     *
     * @param payload - The raw request body.
     * @param signature - The Stripe signature header.
     *
     * @returns The constructed Stripe event.
     *
     * @throws Error if the webhook signature is invalid.
     */
    static constructWebhookEvent(payload: Buffer, signature: string): Stripe.Event {
        try {
            return this.getStripe().webhooks.constructEvent(payload, signature, config.STRIPE.WEBHOOK_SECRET);
        } catch (error) {
            logger.error('Error constructing Stripe webhook event:', error);
            throw error instanceof Error ? error : new Error('Invalid webhook signature');
        }
    }

    /**
     * Refunds a Stripe PaymentIntent.
     *
     * @param paymentIntentId - The ID of the PaymentIntent to refund.
     *
     * @returns The refund object.
     *
     * @throws Error if the refund fails.
     */
    static async refundPaymentIntent(paymentIntentId: string): Promise<Stripe.Refund> {
        try {
            return await this.getStripe().refunds.create({
                payment_intent: paymentIntentId,
            });
        } catch (error) {
            logger.error(`Error refunding Stripe PaymentIntent ${paymentIntentId}:`, error);
            throw error instanceof Error ? error : new Error('Failed to refund PaymentIntent');
        }
    }
}
