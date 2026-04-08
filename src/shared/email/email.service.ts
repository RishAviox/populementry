import sgMail from '@sendgrid/mail';
import config from '../../config/config';
import logger from '../../common/logger';
import { EmailDeliveryError } from '../../common/errors';

// Initialize SendGrid with API key
sgMail.setApiKey(config.SENDGRID.API_KEY);

export class EmailService {
    /**
     * Sends an email using SendGrid dynamic templates.
     * 
     * @param to - The recipient's email address.
     * @param templateId - The SendGrid template ID.
     * @param dynamicTemplateData - The data to be included in the email template.
     * 
     * @throws EmailDeliveryError if there is a problem sending the email.
     */
    static async sendEmail(to: string, templateId: string, dynamicTemplateData: any): Promise<void> {
        const msg = {
            to,
            from: config.SENDGRID.FROM_EMAIL,
            templateId,
            dynamicTemplateData,
        };

        try {
            await sgMail.send(msg);
            logger.info(`Email sent to: ${to} via SendGrid`);
        } catch (error) {
            logger.error(`Error sending email via SendGrid: ${error}`);
            throw new EmailDeliveryError();
        }
    }
}
