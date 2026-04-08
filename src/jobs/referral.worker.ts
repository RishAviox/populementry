import { Worker, Job } from 'bullmq';
import { getRedisClient } from '../lib/redis';
import { AppDataSource, connectDB } from '../lib/db';
import { Referral } from '../modules/referral/referral.model';
import { ReferralService } from '../modules/referral/referral.service';
import logger from '../common/logger';

async function initializeWorker() {
    try {
        await connectDB();
        logger.info('Database connected for referral worker');

        const referralWorker = new Worker(
            'referral-status',
            async (job: Job) => {
                const { referralId } = job.data;

                try {
                    const referralRepository = AppDataSource.getRepository(Referral);
                    const referral = await referralRepository.findOne({ where: { id: referralId }, relations: ['referrer', 'referred']});

                    if (!referral) {
                        logger.warn(`Referral with ID ${referralId} not found`);

                        return;
                    }

                    const queryRunner = AppDataSource.createQueryRunner();
                    await queryRunner.connect();
                    await queryRunner.startTransaction();

                    try {
                        await ReferralService.updateReferralStatus(referral, queryRunner);
                        await queryRunner.commitTransaction();
                        logger.info(`Successfully updated referral status for referral ID: ${referralId}`);
                    } catch (error) {
                        await queryRunner.rollbackTransaction();
                        logger.error(`Error processing referral status update: ${error}`);

                        throw error;
                    } finally {
                        await queryRunner.release();
                    }
                } catch (error) {
                    if (error instanceof Error) {
                        logger.error(`Referral worker failed for job ${job.id}: ${error.message}`);
                    } else {
                        logger.error(`Referral worker failed for job ${job.id}: ${error}`);
                    }
                }
            },
            {
                connection: getRedisClient(),
                concurrency: 5,
                limiter: {
                    max: 10,
                    duration: 1000, 
                },
            }
        );

        referralWorker.on('failed', async (job, err) => {
            if (job) {
                logger.error(`Referral job ${job.id} failed for referral ID ${job.data.referralId}: ${err.message}`);
            } else {
                logger.error(`Referral worker job failed: ${err.message}`);
            }
        });

        referralWorker.on('completed', async (job) => logger.info(`Referral job ${job.id} for referral ID ${job.data.referralId} completed successfully`));

        logger.info('Referral status worker started');
    }  catch (error) {
        logger.error(`Failed to initialize referral worker: ${error}`);
        process.exit(1);
    }
}

initializeWorker();
