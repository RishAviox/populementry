import express from 'express';
import cors from 'cors';
import helmet from 'helmet';

import routes from './routes';
import config from './config/config';
import logging from './common/middlewares/logging';
import rateLimit from './common/middlewares/rate-limiting';
import errorHandler from './common/middlewares/error-handler';
import { FundingController } from './modules/funding/funding.controller';

// Create an instance of the Express application
const server = express();

// Health check endpoint (before other middleware to avoid rate limiting)
server.get('/health', (req, res) => {
    res.status(200).json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: process.env.NODE_ENV || 'development'
    });
});

// Stripe webhook must be parsed as raw BEFORE express.json()
server.post(
    '/api/v1/funding/webhooks/stripe',
    express.raw({ type: 'application/json' }),
    FundingController.handleStripeWebhook
);

// PayPal webhook must be parsed as raw BEFORE express.json()
server.post(
    '/api/v1/funding/webhooks/paypal',
    express.raw({ type: 'application/json' }),
    FundingController.handlePayPalWebhook
);

// Apply security-related HTTP headers using helmet
server.use(helmet());

// Define allowed origins for CORS (used by both OPTIONS handler and CORS middleware)
const allowedOrigins = [
    config.FRONTEND_URL,
    'https://app.populemetry.com',
    'http://app.populemetry.com',
    'https://www.populemetry.com',
    'http://www.populemetry.com',
    "http://localhost:8001",
    "http://localhost:5173"
].filter(Boolean); // Remove any undefined/null values

// Helper function to check if origin is allowed
const isOriginAllowed = (origin: string | undefined): boolean => {
    if (!origin) {
        return true; // Allow requests with no origin (like mobile apps or curl requests)
    }

    if (allowedOrigins.includes(origin)) {
        return true;
    }

    // In development, allow localhost origins
    if (config.NODE_ENV === 'development' && origin.startsWith('http://localhost')) {
        return true;
    }

    return false;
};

// Explicitly handle OPTIONS preflight requests before CORS middleware
// This ensures preflight requests are handled even if CORS middleware has issues
// and bypasses rate limiting (which is configured to skip OPTIONS)
server.options('*', (req, res) => {
    const origin = req.headers.origin;

    // Validate origin
    if (origin && !isOriginAllowed(origin)) {
        res.status(403).json({ error: 'Not allowed by CORS' });
        return;
    }

    // Set CORS headers
    if (origin && isOriginAllowed(origin)) {
        res.header('Access-Control-Allow-Origin', origin);
    } else if (!origin) {
        res.header('Access-Control-Allow-Origin', '*');
    }
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.header('Access-Control-Allow-Credentials', 'true');
    res.header('Access-Control-Max-Age', '86400'); // 24 hours
    res.sendStatus(204); // No Content
});

// Apply cross-origin resource sharing

server.use(cors({
    origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    exposedHeaders: ['Content-Range', 'X-Content-Range'],
    maxAge: 86400 // 24 hours
}));

// Parse incoming JSON requests
server.use(express.json());

server.use(logging);
server.use(rateLimit);

// Register routes under the /api/v1 endpoint
server.use(routes);

// Apply custom error-handling middleware
server.use(errorHandler);

export default server;
