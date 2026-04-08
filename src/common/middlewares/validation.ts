import { body, query, validationResult } from 'express-validator';
import { Request, Response, NextFunction, RequestHandler } from 'express';

const handleValidationErrors = (req: Request, res: Response, next: NextFunction): void => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }

    next();
}

// Middleware to validate the input for requesting a magic link
export const validateRequestMagicLink: RequestHandler[] = [
    body('email')
        .isEmail()
        .withMessage('Email must be a valid email address'),
    handleValidationErrors
];

// Middleware to validate the input for verifying a magic link token
export const validateVerifyToken: RequestHandler[] = [
    body('token')
        .notEmpty()
        .withMessage('Token cannot be empty')
        .isString()
        .withMessage('A valid token must be provided')
        .isLength({ min: 64, max: 64 })
        .withMessage('Token must be a valid 64-character string'),
    handleValidationErrors,
];

// Middleware to validate the input for registering a new user
export const validateRegisterUser: RequestHandler[] = [
    body('email')
        .isEmail()
        .withMessage('Email must be a valid email address'),
    body('referralCode')
        .optional()
        .isAlphanumeric()
        .withMessage('Referral code must be alphanumeric')
        .isLength({ min: 12, max: 12 })
        .withMessage('Referral code must be a valid 12-character alphanumeric string'),
    handleValidationErrors,
];

// Middleware to validate the input for resending a confirmation email
export const validateConfirmRegistration: RequestHandler[] = [
    query('token')
        .notEmpty()
        .withMessage('Token cannot be empty')
        .isString()
        .withMessage('A valid token must be provided')
        .isLength({ min: 64, max: 64 })
        .withMessage('Token must be a valid 64-character string'),
    query('referralCode')
        .optional()
        .isAlphanumeric()
        .withMessage('Referral code must be alphanumeric')
        .isLength({ min: 12, max: 12 })
        .withMessage('Referral code must be a valid 12-character alphanumeric string'),
    handleValidationErrors,
];

// Middleware to validate the input for resending a confirmation email
export const validateResendConfirmation: RequestHandler[] = [
    body('email')
        .isEmail()
        .withMessage('Email must be a valid email address'),
    handleValidationErrors,
];

// Middleware to validate the input for updating a user's first and last name
export const validateUpdateUserNames: RequestHandler[] = [
    body('FNAME')
        .notEmpty()
        .withMessage('First name is required')
        .isString()
        .withMessage('First name must be a string'),
    body('LNAME')
        .notEmpty()
        .withMessage('Last name is required')
        .isString()
        .withMessage('Last name must be a string'),
    handleValidationErrors,
];

// Middleware to validate the input for starting funding
export const validateStartFunding: RequestHandler[] = [
    body('amountCents')
        .notEmpty()
        .withMessage('Amount in cents is required')
        .isNumeric()
        .withMessage('Amount must be a numeric value'),
    handleValidationErrors,
];

// Middleware to validate the input for requesting an invite via email
export const validateGetFundingTransactions: RequestHandler[] = [
    query('page')
        .optional()
        .isInt({ min: 1 })
        .withMessage('Page must be a positive integer'),
    query('limit')
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage('Limit must be between 1 and 100'),
    handleValidationErrors
];

// Middleware to validate the input for getting global funding activity
export const validateGetFundingActivity: RequestHandler[] = [
    query('limit')
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage('Limit must be between 1 and 100'),
    handleValidationErrors
];

// Middleware to validate the input for requesting an invite via email
export const validateGetReferralSummary: RequestHandler[] = [
    query('limit')
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage('Limit must be between 1 and 100'),
    handleValidationErrors,
];

// Middleware to validate the input for getting a user's referral activity
export const validateGetReferralActivity: RequestHandler[] = [
    query('page')
        .optional()
        .isInt({ min: 1 })
        .withMessage('Page must be a positive integer'),
    query('limit')
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage('Limit must be between 1 and 100'),
    handleValidationErrors,
];

// Middleware to validate the input for requesting an invite using a magic link
export const validateInviteRequest: RequestHandler[] = [
    body('inviteeEmail')
        .isEmail()
        .withMessage('Email must be a valid email address'),
    body('referralCode')
        .isAlphanumeric()
        .withMessage('Referral code must be alphanumeric')
        .isLength({ min: 12, max: 12 })
        .withMessage('Referral code must be a valid 12-character alphanumeric string'),
    handleValidationErrors,
];

// Middleware to validate the input for confirming an invite using a magic link
export const validateInviteConfirm: RequestHandler[] = [
    query('token')
        .notEmpty()
        .withMessage('Token cannot be empty')
        .isString()
        .withMessage('A valid token must be provided')
        .isLength({ min: 64, max: 64 })
        .withMessage('Token must be a valid 64-character string'),
    query('referralCode')
        .isAlphanumeric()
        .withMessage('Referral code must be alphanumeric')
        .isLength({ min: 12, max: 12 })
        .withMessage('Referral code must be a valid 12-character alphanumeric string'),
    handleValidationErrors,
];

// Middleware to validate the input for getting the leaderboard
export const validateGetLeaderboard: RequestHandler[] = [
    query('page')
        .optional()
        .isInt({ min: 1 })
        .withMessage('Page must be a positive integer'),
    query('limit')
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage('Limit must be between 1 and 100'),
    handleValidationErrors,
];
