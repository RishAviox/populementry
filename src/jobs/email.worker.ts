import { Worker, Job } from 'bullmq';
import { getRedisClient } from '../lib/redis';
import { EmailService } from '../shared/email/email.service';
import logger from '../common/logger';

const priorityEmailWorker = new Worker(
    'emails-high-priority',
    async (job: Job) => {
        const { email, templateId, data } = job.data;

        try {
            await EmailService.sendEmail(email, templateId, data);
            logger.info(`High-priority email sent to ${email}`);
        } catch (error) {
            if (error instanceof Error) {
                logger.error(`Failed to send email to ${email}: ${error.message}`);
            } else {
                logger.error(`Failed to send email to ${email}: ${error}`);
            }

            throw error;
        }
    },
    {
        connection: getRedisClient(),
        concurrency: 5,
        limiter: {
            max: 15,
            duration: 1000, 
        },
    }
);

const standardEmailWorker = new Worker(
    'emails',
    async (job: Job) => {
        const { email, templateId, data } = job.data;

        try {
            await EmailService.sendEmail(email, templateId, data);
            logger.info(`Standard email sent to ${email}`);
        } catch (error) {
            if (error instanceof Error) {
                logger.error(`Failed to send email to ${email}: ${error.message}`);
            } else {
                logger.error(`Failed to send email to ${email}: ${error}`);
            }

            throw error;
        }
    },
    {
        connection: getRedisClient(),
        concurrency: 3,
        limiter: {
            max: 10,
            duration: 1000, 
        },
    }
);

const handleJobFailure = async (job: Job | undefined, err: Error, queueName: string) => {
    if (job) {
        logger.error(`Job ${job.id} in ${queueName} failed for email ${job.data.email}: ${err.message}`);
        if (job.attemptsMade >= 3) logger.error(`Email to ${job.data.email} in ${queueName} failed after maximum retries`);
    } else {
        logger.error(`Job failed in ${queueName}: ${err.message}`);
    }
};

priorityEmailWorker.on('failed', async (job, err) => handleJobFailure(job, err, 'emails-high-priority'));
standardEmailWorker.on('failed', async (job, err) => handleJobFailure(job, err, 'emails'));

priorityEmailWorker.on('completed', async (job) => logger.info(`Priority email job ${job.id} for ${job.data.email} completed successfully`));
standardEmailWorker.on('completed', async (job) => logger.info(`Standard email job ${job.id} for ${job.data.email} completed successfully`));

logger.info('Email workers started');
