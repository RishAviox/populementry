import { StatusCodes } from 'http-status-codes';

export class UserNotFoundError extends Error {
    public status: number;

    constructor(message = 'User not found') {
        super(message);
        this.name = 'UserNotFoundError';
        this.status = StatusCodes.NOT_FOUND;
    }
}

export class UserAlreadyExistsError extends Error {
    public status: number;

    constructor(message = 'User already exists') {
        super(message);
        this.name = 'UserAlreadyExistsError';
        this.status = StatusCodes.CONFLICT;
    }
}

export class EmailAlreadyConfirmedError extends Error {
    public status: number;

    constructor(message = 'Email already confirmed') {
        super(message);
        this.name = 'EmailAlreadyConfirmedError';
        this.status = StatusCodes.CONFLICT;
    }
}

export class InvalidFundingAmountError extends Error {
    public status: number;
    constructor(message = 'Invalid funding amount') {
        super(message);
        this.name = 'InvalidFundingAmountError';
        this.status = StatusCodes.BAD_REQUEST;
    }
}

export class FundingTransactionNotFoundError extends Error {
    public status: number;

    constructor(message = 'Funding transaction not found') {
        super(message);
        this.name = 'FundingTransactionNotFoundError';
        this.status = StatusCodes.NOT_FOUND;
    }
}

export class PayPaylOrderIdError extends Error {
    public status: number;

    constructor(message = 'PayPal Order ID is required') {
        super(message);
        this.name = 'PayPaylOrderIdError';
        this.status = StatusCodes.BAD_REQUEST;
    }
}

export class ReferralCodeInvalidError extends Error {
    public status: number;

    constructor(message = 'Invalid referral code') {
        super(message);
        this.name = 'ReferralCodeInvalidError';
        this.status = StatusCodes.BAD_REQUEST;
    }
}

export class ReferralAlreadyExistsError extends Error {
    public status: number;

    constructor(message = 'User has already been referred') {
        super(message);
        this.name = 'ReferralAlreadyExistsError';
        this.status = StatusCodes.CONFLICT;
    }
}

export class InvalidTokenError extends Error {
    public status: number;

    constructor(message = 'Invalid token') {
        super(message);
        this.name = 'InvalidTokenError';
        this.status = StatusCodes.BAD_REQUEST;
    }
}

export class TokenExpiredError extends Error {
    public status: number;

    constructor(message = 'Token expired') {
        super(message);
        this.name = 'TokenExpiredError';
        this.status = StatusCodes.FORBIDDEN;
    }
}

export class TokenAlreadyUsedError extends Error {
    public status: number;

    constructor(message = 'Token already used') {
        super(message);
        this.name = 'TokenAlreadyUsedError';
        this.status = StatusCodes.FORBIDDEN;
    }
}

export class EmailDeliveryError extends Error {
    public status: number;

    constructor(message = 'Failed to send email') {
        super(message);
        this.name = 'EmailDeliveryError';
        this.status = StatusCodes.BAD_GATEWAY;
    }
}
