import sgMail from '@sendgrid/mail';

import { EmailService } from './email.service';
import { EmailDeliveryError} from '../../common/errors';
import config from '../../config/config';

jest.mock('@sendgrid/mail');

describe('EmailService', () => {
    const originalApiKey = process.env.SENDGRID_API_KEY;

    beforeAll(() => {
        sgMail.setApiKey = jest.fn();
        sgMail.setApiKey('test-api-key');
    });

    afterAll(() => {
        process.env.SENDGRID_API_KEY = originalApiKey;
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('sendEmail', () => {
        it('should send a valid email successfully', async () => {
            const to = 'user@example.com';
            const templateId = 'test-template-id';
            const dynamicTemplateData = { name: 'Bruce Wayne' };
            
            (sgMail.send as jest.Mock).mockResolvedValueOnce(undefined);
    
            await EmailService.sendEmail(to, templateId, dynamicTemplateData);
    
            expect(sgMail.send).toHaveBeenCalledWith({
                to,
                from: config.SENDGRID.FROM_EMAIL,
                templateId,
                dynamicTemplateData,
            });
        });
        
        it('should throw an error when email sending fails', async () => {
            const to = 'user@example.com';
            const templateId = 'test-template-id';
            const dynamicTemplateData = { name: 'Bruce Wayne' };
            
            (sgMail.send as jest.Mock).mockRejectedValueOnce(new Error('SendGrid error'));
    
            await expect(EmailService.sendEmail(to, templateId, dynamicTemplateData)).rejects.toThrow(EmailDeliveryError);

            expect(sgMail.send).toHaveBeenCalledWith({
                to,
                from: config.SENDGRID.FROM_EMAIL,
                templateId,
                dynamicTemplateData,
            });
        });
    
        it('should throw an error when an unknown error occurs', async () => {
            const to = 'user@example.com';
            const templateId = 'test-template-id';
            const dynamicTemplateData = { name: 'Bruce Wayne' };
    
            (sgMail.send as jest.Mock).mockRejectedValueOnce('Unknown error');
    
            await expect(EmailService.sendEmail(to, templateId, dynamicTemplateData)).rejects.toThrow(EmailDeliveryError);

            expect(sgMail.send).toHaveBeenCalledWith({
                to,
                from: config.SENDGRID.FROM_EMAIL,
                templateId,
                dynamicTemplateData,
            });
        });
    });
});
